import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { EVALS, REPO } from './paths.mjs';

const RESERVED = new Set(['settings.json', 'append-system-prompt.md', 'variant.json']);
const LIVE_PATHS = ['AGENTS.md', 'CLAUDE.md', '.claude/settings.json', '.claude/agents', '.claude/skills', 'tools/run-with-emulators.mjs', 'docs/conventions/testing.md'];

function filesUnder(root, relative = '') {
  const absolute = path.join(root, relative);
  if (!existsSync(absolute)) return [];
  if (statSync(absolute).isFile()) return [relative];
  return readdirSync(absolute).flatMap((name) => filesUnder(root, path.join(relative, name)));
}

export function loadVariant(name) {
  if (name === 'historical') return { name, files: {}, settings: path.join(EVALS, 'variants', 'baseline', 'settings.json'), appendSystemPrompt: null };
  if (name === 'live') {
    const files = Object.fromEntries(LIVE_PATHS.flatMap((item) => filesUnder(REPO, item)).map((file) => [file, path.join(REPO, file)]));
    return { ...loadVariant('baseline'), name, files };
  }
  const directory = path.join(EVALS, 'variants', name);
  if (!existsSync(directory)) throw new Error(`找不到 variant：${name}`);
  const manifest = path.join(directory, 'variant.json');
  const parent = existsSync(manifest) ? loadVariant(JSON.parse(readFileSync(manifest, 'utf8')).extends) : { files: {}, settings: null, appendSystemPrompt: null };
  const own = (file, fallback) => (existsSync(path.join(directory, file)) ? path.join(directory, file) : fallback);
  const files = Object.fromEntries(filesUnder(directory).filter((file) => !RESERVED.has(file)).map((file) => [file, path.join(directory, file)]));
  return {
    name,
    files: { ...parent.files, ...files },
    settings: own('settings.json', parent.settings),
    appendSystemPrompt: own('append-system-prompt.md', parent.appendSystemPrompt),
  };
}
