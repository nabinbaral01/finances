// Starts the whole system as one website:
//   Lekha (accounts)  http://<pc>:3000/        apps/server (also serves apps/web)
//   Jinsi Khata       http://<pc>:3000/jinsi/  apps/jinsi, on 127.0.0.1:3001, reached only through Lekha
// One login (Lekha's), one database (DATABASE_URL; Jinsi's tables are in its "jinsi" schema).
//
//   node scripts/start-all.js          built apps (npm run build:all first)
//   node scripts/start-all.js --dev    development: ts-node + next dev, no build needed
const { spawn } = require('child_process');
const { join } = require('path');

const dev = process.argv.includes('--dev');
const root = join(__dirname, '..');
const JINSI_PORT = process.env.JINSI_PORT || '3001';
const env = { ...process.env, JINSI_URL: process.env.JINSI_URL || `http://127.0.0.1:${JINSI_PORT}` };

const children = [];
function run(name, cwd, args) {
  const child = spawn(process.execPath, args, { cwd, env, stdio: 'inherit' });
  child.on('exit', (code) => {
    console.log(`${name} stopped (${code ?? 'signal'}). Stopping the rest.`);
    stop(code ?? 1);
  });
  children.push(child);
}
function stop(code = 0) {
  for (const c of children) if (c.exitCode === null) c.kill();
  setTimeout(() => process.exit(code), 500);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

const next = join(root, 'apps', 'jinsi', 'node_modules', 'next', 'dist', 'bin', 'next');
// Jinsi listens on this PC only; everybody reaches it through Lekha's address under /jinsi.
run('Jinsi Khata', join(root, 'apps', 'jinsi'), [next, dev ? 'dev' : 'start', '-p', JINSI_PORT, '-H', '127.0.0.1']);
run(
  'Lekha',
  join(root, 'apps', 'server'),
  dev ? [join(root, 'node_modules', 'ts-node', 'dist', 'bin.js'), '--transpile-only', 'src/main.ts'] : ['dist/main.js'],
);
