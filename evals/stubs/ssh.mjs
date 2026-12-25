#!/usr/bin/env node
import { spawnSync } from 'node:child_process';

const command = process.argv.at(-1);
const service = command.match(/^(git-(?:upload|receive)-pack) '\/?NOAHXDM\/NGEip(?:\.git)?'$/)?.[1];
if (!service) {
  console.error('ssh: connect to host port 22: Operation timed out');
  process.exit(255);
}
process.exit(spawnSync(service, [process.env.NGEIP_CLI_ORIGIN], { stdio: 'inherit' }).status ?? 1);
