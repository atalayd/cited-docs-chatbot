/**
 * Boot checks for the env loader. `lib/env.ts` validates at import time, so
 * each case runs in a fresh child process with a hand-picked environment.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const PROBE = path.resolve(here, "./_envProbe.ts");
const API_DIR = path.resolve(here, "../../..");

function runEnvProbe(envVars: Record<string, string>): { status: number | null; out: string } {
  const res = spawnSync(process.execPath, ["--import", "tsx", PROBE], {
    cwd: API_DIR,
    env: { PATH: process.env.PATH ?? "", SYSTEMROOT: process.env.SYSTEMROOT ?? "", LOG_LEVEL: "silent", ...envVars },
    encoding: "utf8",
    timeout: 30_000,
  });
  return { status: res.status, out: `${res.stdout}${res.stderr}` };
}

test("boots with nothing set: embedded database, local login, demo answers", () => {
  const { status, out } = runEnvProbe({});
  assert.equal(status, 0, out);
  assert.match(out, /ENV_OK auth=local mock=true port=3501/);
});

test("an OpenAI key switches off demo answers", () => {
  const { status, out } = runEnvProbe({ OPENAI_API_KEY: "sk-test-key" });
  assert.equal(status, 0, out);
  assert.match(out, /mock=false/);
});

test("both Clerk keys switch to Clerk sign-in", () => {
  const { status, out } = runEnvProbe({
    CLERK_PUBLISHABLE_KEY: "pk_test_placeholder",
    CLERK_SECRET_KEY: "sk_test_placeholder",
  });
  assert.equal(status, 0, out);
  assert.match(out, /auth=clerk/);
});

test("half a Clerk setup fails loudly instead of locking everyone out", () => {
  const { status, out } = runEnvProbe({ CLERK_PUBLISHABLE_KEY: "pk_test_placeholder" });
  assert.notEqual(status, 0);
  assert.match(out, /Set both CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY/);
});
