import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const EVALS = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const REPO = path.dirname(EVALS);
export const HOME = homedir();
export const SANDBOXES = path.join(HOME, '.cache', 'ngeip');
export const RESULTS = path.join(EVALS, 'results');
export const DEPENDENCIES = path.join(HOME, '.cache', 'ngeip-dependencies');
