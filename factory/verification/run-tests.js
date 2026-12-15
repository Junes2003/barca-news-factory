const { spawnSync } = require('node:child_process');
const path = require('node:path');

const args = process.argv.slice(2);
let appDir = path.resolve(__dirname, '../../app');

for (let index = 0; index < args.length; index += 1) {
  if (args[index] === '--app-dir' && args[index + 1]) {
    appDir = path.resolve(args[index + 1]);
    index += 1;
  } else {
    console.error(`Unknown argument: ${args[index]}`);
    process.exit(2);
  }
}

const result = spawnSync(
  process.execPath,
  ['--test', path.join(__dirname, 'tests', 'app.test.js')],
  {
    cwd: __dirname,
    env: { ...process.env, BARCA_APP_DIR: appDir },
    stdio: 'inherit'
  }
);

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
