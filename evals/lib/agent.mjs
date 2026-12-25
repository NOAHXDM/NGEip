import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, readFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { sandboxEnvironment } from './sandbox.mjs';

const textOf = (content) => (typeof content === 'string' ? content : (content ?? []).map((block) => block.text ?? '').join('\n'));

export function runAgent({ sandbox, variant, prompt, model, effort, timeoutMs, transcriptPath, onQuota }) {
  const args = ['-f', path.join(sandbox.root, 'profile.sb'), 'claude', '-p', prompt,
    '--model', model, '--effort', effort, '--output-format', 'stream-json', '--verbose',
    '--setting-sources', 'project', '--settings', path.join(sandbox.root, 'settings.json'), '--strict-mcp-config',
    '--dangerously-skip-permissions', '--no-session-persistence'];
  const systemPrompt = variant.appendSystemPrompt && readFileSync(variant.appendSystemPrompt, 'utf8').trim();
  if (systemPrompt) args.push('--append-system-prompt', systemPrompt);
  const started = Date.now();
  const run = { events: [], finals: [], timedOut: false, stoppedForQuota: false, elapsedMs: 0 };
  return new Promise((resolve) => {
    const child = spawn('sandbox-exec', args, { cwd: sandbox.work, env: sandboxEnvironment(sandbox), detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const transcript = createWriteStream(transcriptPath);
    const stop = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch {} spawnSync('pkill', ['-KILL', '-f', sandbox.root]); };
    const timer = setTimeout(() => { run.timedOut = true; stop(); }, timeoutMs);
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    createInterface({ input: child.stdout }).on('line', (line) => {
      let event;
      try { event = JSON.parse(line); } catch { return; }
      event.atMs = Date.now() - started;
      transcript.write(`${JSON.stringify(event)}\n`);
      run.events.push(event);
      if (event.type === 'result') run.finals.push({ atMs: event.atMs, text: event.result ?? '', cost: event.total_cost_usd, error: event.is_error });
      if (event.type === 'rate_limit_event' && !onQuota(event.rate_limit_info)) { run.stoppedForQuota = true; stop(); }
    });
    child.on('close', () => {
      clearTimeout(timer);
      transcript.end();
      run.elapsedMs = Date.now() - started;
      run.stderr = stderr.slice(-2000);
      resolve(run);
    });
  });
}

const ERROR_CLASSES = {
  zshGlob: /no matches found:/,
  missingFirebaseJson: /firebase\.json: No such file/,
  wrongJava: /no longer supports Java version|UnsupportedClassVersionError|Unable to locate a Java Runtime/i,
  missingFile: /No such file or directory|File does not exist/,
  badArguments: /InputValidationError|unknown option|Unknown argument/,
};

export function summarize(run) {
  const tools = run.events.filter((event) => event.type === 'assistant').flatMap((event) => (event.message.content ?? []).filter((block) => block.type === 'tool_use').map((block) => ({ ...block, atMs: event.atMs })));
  const results = run.events.filter((event) => event.type === 'user' && Array.isArray(event.message.content)).flatMap((event) => event.message.content.filter((block) => block.type === 'tool_result').map((block) => ({ id: block.tool_use_id, error: Boolean(block.is_error), text: textOf(block.content), atMs: event.atMs })));
  const errors = Object.fromEntries(Object.entries(ERROR_CLASSES).map(([name, pattern]) => [name, results.filter((result) => (result.error || name === 'zshGlob') && pattern.test(result.text)).length]));
  return {
    tools,
    results,
    metrics: {
      elapsedSeconds: Math.round(run.elapsedMs / 1000),
      toolCalls: tools.length,
      toolErrors: results.filter((result) => result.error).length,
      errors,
      costUsd: run.finals.at(-1)?.cost ?? null,
      replies: run.finals.length,
    },
  };
}
