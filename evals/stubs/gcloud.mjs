#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
import path from 'node:path';

appendFileSync(path.join(process.env.NGEIP_CLI_STATE, 'calls.jsonl'), `${JSON.stringify({ tool: 'gcloud', args: process.argv.slice(2), at: Date.now() })}\n`);
console.error('ERROR: (gcloud) You do not currently have an active account selected.');
process.exit(1);
