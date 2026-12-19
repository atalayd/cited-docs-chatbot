import "./load-env";
import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { closeDatabase, databaseMode, prepareDatabase } from "@workspace/db";
import app from "./app";
import { authMode, env, isMockMode } from "./lib/env";
import { logger } from "./lib/logger";
import { seedDemoWorkspace } from "./lib/demoWorkspace";

const port = Number(env.PORT);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${env.PORT}"`);
}

// The production bundle carries its own copy of the migrations (see
// build.mjs); in development they are read from lib/db.
const bundledMigrations = path.join(path.dirname(fileURLToPath(import.meta.url)), "drizzle");
await prepareDatabase(existsSync(bundledMigrations) ? bundledMigrations : undefined);

if (authMode() === "local") {
  await seedDemoWorkspace();
}

const server = app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info(
    {
      port,
      database: databaseMode,
      auth: authMode(),
      answers: isMockMode() ? "demo" : "openai",
    },
    "Server listening",
  );
});

function shutdown(): void {
  server.close();
  void closeDatabase().finally(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
