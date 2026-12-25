import cli from '@angular/cli';

process.env.BROWSERSLIST_IGNORE_OLD_DATA = '1';
const exitCode = await cli.default({ cliArgs: ['build', ...process.argv.slice(2)] });
process.exit(exitCode);
