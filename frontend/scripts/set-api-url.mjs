// Optional: points a production build at an API on a different domain.
//   API_URL=https://taskflow-api.example.com/api npm run build
// When API_URL is not set this does nothing, and the app calls "/api" on its own origin (see environment.production.ts).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const raw = (process.env.API_URL ?? '').trim();
if (!raw) {
  console.log('API_URL not set: production build will call /api on the same origin.');
  process.exit(0);
}

if (!/^https?:\/\/.+/i.test(raw)) {
  console.error(`API_URL must be a full URL such as https://your-api.example.com/api (got "${raw}").`);
  process.exit(1);
}

const apiUrl = raw.replace(/\/+$/, '');
const target = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'environments', 'environment.production.ts');
const updated = readFileSync(target, 'utf8').replace(/apiUrl: '[^']*'/, `apiUrl: ${JSON.stringify(apiUrl)}`);
writeFileSync(target, updated);
console.log(`environment.production.ts -> apiUrl = ${apiUrl}`);
