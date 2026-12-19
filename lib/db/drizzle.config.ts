import { defineConfig } from "drizzle-kit";

// Paths are relative to lib/db, where the package scripts run.
// `generate` only reads the schema. `push` needs DATABASE_URL.
export default defineConfig({
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "",
  },
});
