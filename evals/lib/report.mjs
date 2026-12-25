import { existsSync, globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RESULTS } from './paths.mjs';

const mean = (numbers) => numbers.reduce((sum, value) => sum + value, 0) / numbers.length;

export function loadResults(runs) {
  return runs.flatMap((name) => {
    const directory = path.join(RESULTS, name);
    if (!existsSync(directory)) return [];
    return globSync('*/*/*/result.json', { cwd: directory }).map((file) => JSON.parse(readFileSync(path.join(directory, file), 'utf8')));
  });
}

export function printReport(runs) {
  const groups = Object.groupBy(loadResults(runs), (result) => `${result.case}\t${result.variant}`);
  for (const [key, results] of Object.entries(groups).sort()) {
    const [name, variant] = key.split('\t');
    const score = Math.round(mean(results.map((result) => result.score)) * 100);
    const seconds = Math.round(mean(results.map((result) => result.metrics.elapsedSeconds)));
    console.log(`\n${name} [${results[0].split}] ${variant}：${score}%（n=${results.length}，平均 ${seconds} 秒）`);
    for (const { id } of results[0].checks) {
      const passed = results.filter((result) => result.checks.find((item) => item.id === id)?.pass).length;
      if (passed < results.length) console.log(`  ✗ ${id} ${passed}/${results.length}`);
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) printReport(process.argv.slice(2));
