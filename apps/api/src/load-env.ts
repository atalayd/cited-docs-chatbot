import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Reads the repository root .env when there is one. Variables already set in
// the shell win. Imported first in index.ts so lib/env sees the values.
const envFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../.env");
if (existsSync(envFile)) process.loadEnvFile(envFile);
