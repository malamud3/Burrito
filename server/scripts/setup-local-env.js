import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';

const ENV_PATH = path.resolve(process.cwd(), '.env');
const DEFAULT_DEV_PASSWORD = 'BurritoDevPassword123!';

function parseEnvFile(content) {
  const values = new Map();
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const equalsIndex = line.indexOf('=');
    if (equalsIndex <= 0) continue;
    const key = line.slice(0, equalsIndex).trim();
    const value = line.slice(equalsIndex + 1).trim();
    values.set(key, value);
  }
  return values;
}

const existingContent = fs.existsSync(ENV_PATH)
  ? fs.readFileSync(ENV_PATH, 'utf8')
  : '';
const existing = parseEnvFile(existingContent);
const hasValue = (key) => Boolean(
  existing.get(key)?.replace(/^(['"])(.*)\1$/, '$2').trim(),
);

const localUser = process.env.USER ? `${encodeURIComponent(process.env.USER)}@` : '';
const defaults = {
  DATABASE_URL: `postgresql://${localUser}localhost:5432/burrito`,
  SESSION_SECRET: crypto.randomBytes(32).toString('base64'),
  STUDENT_ACCESS_CODES: 'R01,R02,R03,R04,R05',
  RESEARCHER_USERNAME: 'researcher',
  RESEARCHER_PASSWORD_HASH: `'${await bcrypt.hash(DEFAULT_DEV_PASSWORD, 12)}'`,
  CLIENT_ORIGINS: 'http://localhost:5173,http://127.0.0.1:5173',
  PORT: '3001',
};

const addedKeys = Object.entries(defaults)
  .filter(([key]) => !hasValue(key))
  .map(([key, value]) => `${key}=${value}`);

if (addedKeys.length === 0) {
  console.info('.env already contains all required variables. No changes made.');
} else {
  const nextLines = existingContent
    ? existingContent.trimEnd().split(/\r?\n/)
    : [];
  nextLines.push(...addedKeys);
  fs.writeFileSync(ENV_PATH, `${nextLines.join('\n')}\n`, { mode: 0o600 });
  fs.chmodSync(ENV_PATH, 0o600);

  const addedNames = addedKeys.map((line) => line.slice(0, line.indexOf('=')));
  console.info(`Updated .env with missing keys: ${addedNames.join(', ')}`);
  if (addedNames.includes('RESEARCHER_PASSWORD_HASH')) {
    console.info(
      `Dev researcher login -> username: researcher | password: ${DEFAULT_DEV_PASSWORD}`,
    );
  }
}
