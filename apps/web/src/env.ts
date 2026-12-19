/**
 * Build-time values for the web client. Everything that depends on how the
 * server is configured (sign-in, demo answers) comes from the API at boot
 * instead; see lib/runtime-config.tsx.
 */
export const env = {
  BASE_URL: import.meta.env.BASE_URL ?? "/",
};

export const basePath: string = env.BASE_URL.replace(/\/$/, "");
