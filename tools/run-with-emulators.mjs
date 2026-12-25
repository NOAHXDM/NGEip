import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HOST = '127.0.0.1';
const RULES_FILES = ['firestore.rules', 'storage.rules'];
const MINIMUM_JDK = 21;
const HOMEBREW_JDK_HOMES = ['/opt/homebrew', '/usr/local'].map((prefix) => `${prefix}/opt/openjdk@${MINIMUM_JDK}`);

function installedJdkMajor(java) {
  const { stderr } = spawnSync(java, ['-version'], { encoding: 'utf8' });
  return Number(stderr?.match(/version "(\d+)/)?.[1] ?? 0);
}

export function withSupportedJdk(env, jdkMajor = installedJdkMajor) {
  if (jdkMajor('java') >= MINIMUM_JDK) return env;
  const home = HOMEBREW_JDK_HOMES.find((candidate) => jdkMajor(`${candidate}/bin/java`) >= MINIMUM_JDK);
  if (!home) throw new Error(`Emulator 需要 JDK ${MINIMUM_JDK} 以上，請執行 brew install openjdk@${MINIMUM_JDK} 或將 java 指向支援的版本`);
  return { ...env, JAVA_HOME: home, PATH: `${home}/bin:${env.PATH}` };
}

export function emulatorConfig(ports) {
  const at = (port) => ({ host: HOST, port });
  return {
    firestore: { rules: 'firestore.rules' },
    storage: { rules: 'storage.rules' },
    emulators: {
      firestore: { ...at(ports.firestore), websocketPort: ports.websocket },
      auth: at(ports.auth),
      storage: at(ports.storage),
      hub: at(ports.hub),
      logging: at(ports.logging),
      ui: { enabled: false },
      singleProjectMode: true,
    },
  };
}

export async function findFreePorts(names) {
  const servers = await Promise.all(names.map(() => new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, HOST, () => resolve(server));
  })));
  const ports = servers.map((server) => server.address().port);
  await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))));
  return Object.fromEntries(names.map((name, index) => [name, ports[index]]));
}

async function main([project, only, command]) {
  if (!command) throw new Error('用法：node tools/run-with-emulators.mjs <project> <emulators> <command>');
  const env = withSupportedJdk(process.env);
  const root = process.cwd();
  const configDir = mkdtempSync(path.join(tmpdir(), 'ngeip-emulators-'));
  let exitCode = 1;
  try {
    for (const file of RULES_FILES) copyFileSync(path.join(root, file), path.join(configDir, file));
    const ports = await findFreePorts(['firestore', 'websocket', 'auth', 'storage', 'hub', 'logging']);
    const configPath = path.join(configDir, 'firebase.json');
    writeFileSync(configPath, JSON.stringify(emulatorConfig(ports)));
    const child = spawn('firebase', ['emulators:exec', '--config', configPath, '--project', project, '--only', only, `cd "$EMULATOR_COMMAND_CWD" && ${command}`], {
      cwd: configDir,
      env: { ...env, TMPDIR: configDir, EMULATOR_COMMAND_CWD: root },
      stdio: 'inherit',
    });
    for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
    exitCode = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', (code) => resolve(code ?? 1));
    });
    return exitCode;
  } finally {
    if (exitCode === 0) rmSync(configDir, { recursive: true, force: true });
    else console.error(`Emulator 紀錄：${configDir}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
