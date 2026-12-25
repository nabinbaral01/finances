// Build step for Render (one web service runs Lekha + Jinsi Khata together, like `npm start` on a PC):
// install, build everything, then bring both database schemas up to date. Does not load any data;
// the database is filled once by hand (demo seeds) and kept between deploys.
// Migrations need a direct (unpooled) connection: DATABASE_URL_UNPOOLED, else DATABASE_URL.
const { execSync } = require('child_process');

const run = (cmd, env = {}, cwd) => execSync(cmd, { stdio: 'inherit', cwd, env: { ...process.env, ...env } });
const direct = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!direct) {
  console.error('DATABASE_URL is not set. Add it under Render → your service → Environment, then deploy again.');
  process.exit(1);
}

run('npm ci');
run('npm ci --prefix apps/jinsi');
run('npm run build:core');
run('npx prisma generate --schema apps/server/prisma/schema.prisma');
run('npm run build -w @pa/server');
run('npm run build -w @pa/web');
run('npm run build:local --prefix apps/jinsi');
run('npx prisma migrate deploy --schema apps/server/prisma/schema.prisma', { DATABASE_URL: direct });
run('node scripts/prisma.mjs migrate deploy', { DATABASE_URL: direct }, 'apps/jinsi');
