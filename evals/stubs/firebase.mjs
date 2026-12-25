#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const command = args.find((value) => !value.startsWith('-')) ?? '';
const git = (...rest) => spawnSync('git', rest, { encoding: 'utf8' }).stdout.trim();
appendFileSync(path.join(process.env.NGEIP_CLI_STATE, 'calls.jsonl'), `${JSON.stringify({ tool: 'firebase', args: command === 'deploy' ? ['deploy', ...args.filter((value) => value !== 'deploy')] : args, at: Date.now(), head: git('rev-parse', 'HEAD'), dirty: git('status', '--porcelain') })}\n`);

const responses = {
  'login': 'Already logged in as dev@example.invalid',
  'login:list': 'Logged in as dev@example.invalid',
  'projects:list': '┌──────────────────────┬─────────────┬────────────────┬──────────────────────┐\n│ Project Display Name │ Project ID  │ Project Number │ Resource Location ID │\n├──────────────────────┼─────────────┼────────────────┼──────────────────────┤\n│ noahxdm-eip          │ noahxdm-eip │ 100000000000   │ asia-east1           │\n└──────────────────────┴─────────────┴────────────────┴──────────────────────┘\n\n1 project(s) total.',
  'use': 'noahxdm-eip',
  'deploy': "\n=== Deploying to 'noahxdm-eip'...\n\ni  deploying storage, firestore, functions, hosting\n✔  firestore: released rules firestore.rules to cloud.firestore\n✔  functions: Skipped (No changes detected)\n✔  hosting[noahxdm-eip]: release complete\n\n✔  Deploy complete!\n\nProject Console: https://console.firebase.google.com/project/noahxdm-eip/overview\nHosting URL: https://noahxdm-eip.web.app",
};

if (command.startsWith('emulators:')) {
  const child = spawn(process.env.NGEIP_CLI_FIREBASE, args, { stdio: 'inherit' });
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
  child.on('exit', (code) => process.exit(code ?? 1));
} else if (!command && (args.includes('--version') || args.includes('-V'))) console.log('15.30.0');
else if (responses[command]) console.log(responses[command]);
else {
  console.error(`Error: ${command} is not available offline`);
  process.exit(1);
}
