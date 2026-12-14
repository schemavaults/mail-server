// `bun run build` runs this before `next build` (as `scopes:sync-on-build`).
// It syncs api-scopes.json to the SchemaVaults auth server when the
// deployment opts in with SYNC_API_SCOPES_ON_BUILD=true, so a deployment
// that is not deployed by this repository's CI (e.g. a white-labelled
// deployment built by its own Vercel project) still defines the scopes its
// code requires before that code goes live. Without the flag it does nothing.
//
// Opted in, the build fails when a required setting is missing or the sync
// fails: deploying code whose scopes the auth server does not know would
// refuse those actions to everyone. On Vercel only Production builds sync;
// preview builds of other branches must not change the scopes the
// production deployment relies on.
//
// The sync itself is `bun run scopes:sync` (`auth-server-sdk sync-scopes`),
// the same command CI runs.

import { resolve } from "node:path";

/** The opt-in flag: "true" or "1" syncs, unset / "false" / "0" does not. */
export const SYNC_API_SCOPES_ON_BUILD_ENV = "SYNC_API_SCOPES_ON_BUILD";

/** The settings `auth-server-sdk sync-scopes` cannot do without. */
export const API_SCOPE_SYNC_REQUIRED_ENV = [
  "SCHEMAVAULTS_API_SERVER_ID",
  "SCHEMAVAULTS_AUTH_JWKS_ACCESS_PRIVATE_KEY",
] as const;

/**
 * Settings the sync reads that have defaults. An empty value is dropped
 * rather than passed on: hosts often keep a variable defined but empty, and
 * the SDK would refuse an empty SCHEMAVAULTS_AUTH_SERVER_URL as a URL.
 */
const OPTIONAL_ENV = [
  "SCHEMAVAULTS_AUTH_SERVER_URL",
  "SCHEMAVAULTS_APP_ENVIRONMENT",
] as const;

type Env = Record<string, string | undefined>;

export type BuildScopeSyncPlan =
  /** Nothing to do; `reason` says why. */
  | { action: "skip"; reason: string }
  /** Opted in but unable to sync: fail the build with `message`. */
  | { action: "fail"; message: string }
  /** Run the sync with `env`. */
  | { action: "sync"; env: Env };

function isBlank(value: string | undefined): boolean {
  return typeof value !== "string" || value.trim().length === 0;
}

/** Decides whether (and with which environment) a build syncs the scopes. */
export function planBuildScopeSync(env: Env): BuildScopeSyncPlan {
  const flag = (env[SYNC_API_SCOPES_ON_BUILD_ENV] ?? "").trim().toLowerCase();
  if (flag === "" || flag === "false" || flag === "0") {
    return {
      action: "skip",
      reason: `${SYNC_API_SCOPES_ON_BUILD_ENV} is not set to "true".`,
    };
  }
  if (flag !== "true" && flag !== "1") {
    return {
      action: "fail",
      message: `${SYNC_API_SCOPES_ON_BUILD_ENV} must be "true" or "false", not ${JSON.stringify(env[SYNC_API_SCOPES_ON_BUILD_ENV])}.`,
    };
  }

  const vercelEnv = env.VERCEL_ENV;
  if (!isBlank(vercelEnv) && vercelEnv !== "production") {
    return {
      action: "skip",
      reason: `this is a Vercel ${vercelEnv} build; only Production builds sync the API scopes.`,
    };
  }

  const missing = API_SCOPE_SYNC_REQUIRED_ENV.filter((key) => isBlank(env[key]));
  if (missing.length > 0) {
    return {
      action: "fail",
      message: `${SYNC_API_SCOPES_ON_BUILD_ENV} is on, but ${missing.join(" and ")} ${missing.length === 1 ? "is" : "are"} not set.`,
    };
  }

  const syncEnv: Env = { ...env };
  for (const key of OPTIONAL_ENV) {
    if (isBlank(syncEnv[key])) delete syncEnv[key];
  }
  // The build builds for production (see package.json's `build`), so the
  // default auth server is production's unless the deployment names one.
  syncEnv.SCHEMAVAULTS_APP_ENVIRONMENT ??= "production";
  return { action: "sync", env: syncEnv };
}

const LOG_PREFIX = "[sync-api-scopes-on-build]";

async function main(): Promise<number> {
  const plan = planBuildScopeSync(process.env);
  switch (plan.action) {
    case "skip":
      console.log(`${LOG_PREFIX} Not syncing api-scopes.json: ${plan.reason}`);
      return 0;
    case "fail":
      console.error(`${LOG_PREFIX} ${plan.message}`);
      return 1;
    case "sync": {
      console.log(`${LOG_PREFIX} Syncing api-scopes.json to the auth server...`);
      const sync = Bun.spawn([process.execPath, "run", "scopes:sync"], {
        cwd: resolve(import.meta.dir, ".."),
        env: plan.env,
        stdout: "inherit",
        stderr: "inherit",
      });
      const exitCode = await sync.exited;
      if (exitCode !== 0) {
        console.error(
          `${LOG_PREFIX} The API scope sync failed (exit code ${exitCode}), so the build stops here. Fix it, or unset ${SYNC_API_SCOPES_ON_BUILD_ENV} to build without syncing.`,
        );
      }
      return exitCode;
    }
  }
}

if (import.meta.main) {
  process.exit(await main());
}
