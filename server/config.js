const splitList = (value) => value
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean);

export function loadConfig(env = process.env) {
  const required = [
    'DATABASE_URL',
    'SESSION_SECRET',
    'STUDENT_ACCESS_CODES',
    'RESEARCHER_USERNAME',
    'RESEARCHER_PASSWORD_HASH',
  ];
  const missing = required.filter((key) => !env[key]?.trim());
  if (missing.length) {
    throw new Error(
      `Missing required server configuration: ${missing.join(', ')}. Run "npm run dev:setup" to initialize a local .env file.`,
    );
  }
  if (env.SESSION_SECRET.length < 32) {
    throw new Error('SESSION_SECRET must contain at least 32 characters');
  }

  const studentAccessCodes = splitList(env.STUDENT_ACCESS_CODES)
    .map((item) => item.toUpperCase());
  if (!studentAccessCodes.length) {
    throw new Error('STUDENT_ACCESS_CODES must contain at least one code');
  }
  const researcherPasswordHash = env.RESEARCHER_PASSWORD_HASH.trim();
  if (!/^\$2[aby]\$\d\d\$/.test(researcherPasswordHash)) {
    throw new Error('RESEARCHER_PASSWORD_HASH must be a bcrypt hash');
  }

  return {
    databaseUrl: env.DATABASE_URL,
    sessionSecret: env.SESSION_SECRET,
    studentAccessCodes: new Set(studentAccessCodes),
    researcherUsername: env.RESEARCHER_USERNAME.trim(),
    researcherPasswordHash,
    clientOrigins: new Set(splitList(
      env.CLIENT_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173',
    )),
    port: Number.parseInt(env.PORT || '3001', 10),
    production: env.NODE_ENV === 'production',
  };
}
