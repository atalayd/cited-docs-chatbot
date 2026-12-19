// Used by env.test.ts: import the env loader and print what it decided.
import { authMode, env, isMockMode } from "../env";

console.log(`ENV_OK auth=${authMode()} mock=${isMockMode()} port=${env.PORT}`);
