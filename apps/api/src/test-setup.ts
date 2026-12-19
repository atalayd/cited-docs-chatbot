// Loaded before every test file (see the "test" script). Tests always use
// the embedded database and the offline embedder, whatever the shell has set.
delete process.env.DATABASE_URL;
delete process.env.OPENAI_API_KEY;
delete process.env.CLERK_PUBLISHABLE_KEY;
delete process.env.CLERK_SECRET_KEY;
process.env.LOG_LEVEL ??= "silent";
