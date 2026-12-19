import { createContext, useContext } from "react";

/** Served by the API at /api/public/config. See apps/api/src/routes/health.ts. */
export type RuntimeConfig = {
  auth: "clerk" | "local";
  clerkPublishableKey: string | null;
  demoAnswers: boolean;
  database: "postgres" | "embedded";
};

// `pnpm dev` starts Vite in under a second while the API takes a few more to
// migrate and seed, so a first page load can land before the API is up.
const CONFIG_ATTEMPTS = 10;
const CONFIG_RETRY_MS = 1000;

export async function loadRuntimeConfig(): Promise<RuntimeConfig> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch("/api/public/config");
      if (res.ok) return (await res.json()) as RuntimeConfig;
      if (attempt >= CONFIG_ATTEMPTS) throw new Error(`The API answered ${res.status}.`);
    } catch (err) {
      if (attempt >= CONFIG_ATTEMPTS) throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, CONFIG_RETRY_MS));
  }
}

const RuntimeConfigContext = createContext<RuntimeConfig | null>(null);

export const RuntimeConfigProvider = RuntimeConfigContext.Provider;

export function useRuntimeConfig(): RuntimeConfig {
  const config = useContext(RuntimeConfigContext);
  if (!config) throw new Error("useRuntimeConfig needs a RuntimeConfigProvider");
  return config;
}
