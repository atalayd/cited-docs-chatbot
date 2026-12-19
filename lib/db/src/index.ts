import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import pg from "pg";
import * as schema from "./schema";

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

/**
 * With DATABASE_URL set we talk to a real Postgres (it needs the pgvector
 * extension). Without it we run Postgres in-process through PGlite, in
 * memory, so a fresh clone works with nothing installed. Embedded data is
 * gone when the process stops.
 */
export const databaseMode: "postgres" | "embedded" = process.env.DATABASE_URL
  ? "postgres"
  : "embedded";

const pgPool =
  databaseMode === "postgres"
    ? new pg.Pool({ connectionString: process.env.DATABASE_URL })
    : null;
const pgDb = pgPool ? drizzlePg(pgPool, { schema }) : null;

const pglite = pgPool ? null : new PGlite({ extensions: { vector } });
const liteDb = pglite ? drizzlePglite(pglite, { schema }) : null;

export const db: Database = (pgDb ?? liteDb)!;

const defaultMigrationsFolder = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../drizzle",
);

/**
 * Enable pgvector and apply the SQL migrations in `lib/db/drizzle`. Safe to
 * run on every boot: drizzle records what it has applied. The bundled server
 * passes its own copy of the folder because `import.meta.url` points at the
 * bundle there.
 */
export async function prepareDatabase(
  migrationsFolder: string = defaultMigrationsFolder,
): Promise<void> {
  if (!existsSync(migrationsFolder)) {
    throw new Error(`Migrations folder not found: ${migrationsFolder}`);
  }
  await db.execute(sql`CREATE EXTENSION IF NOT EXISTS vector`);
  if (pgDb) await migratePg(pgDb, { migrationsFolder });
  if (liteDb) await migratePglite(liteDb, { migrationsFolder });
}

export async function closeDatabase(): Promise<void> {
  await pgPool?.end();
  await pglite?.close();
}

export * from "./schema";
