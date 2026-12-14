import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  API_SCOPE_SYNC_REQUIRED_ENV,
  planBuildScopeSync,
  SYNC_API_SCOPES_ON_BUILD_ENV,
} from "../sync-api-scopes-on-build";

const CONFIGURED = {
  SCHEMAVAULTS_API_SERVER_ID: "acme-mail",
  SCHEMAVAULTS_AUTH_JWKS_ACCESS_PRIVATE_KEY: "private-key",
} as const;

describe("planBuildScopeSync", () => {
  test.each([undefined, "", "  ", "false", "FALSE", "0"])(
    "skips when the flag is %p",
    (flag) => {
      const plan = planBuildScopeSync({
        ...CONFIGURED,
        [SYNC_API_SCOPES_ON_BUILD_ENV]: flag,
      });
      expect(plan.action).toBe("skip");
    },
  );

  test("fails on a flag value it does not understand, rather than guessing", () => {
    const plan = planBuildScopeSync({
      ...CONFIGURED,
      [SYNC_API_SCOPES_ON_BUILD_ENV]: "yes",
    });
    expect(plan).toEqual({
      action: "fail",
      message: `${SYNC_API_SCOPES_ON_BUILD_ENV} must be "true" or "false", not "yes".`,
    });
  });

  test.each(["true", "TRUE", " 1 "])("syncs when the flag is %p", (flag) => {
    const plan = planBuildScopeSync({
      ...CONFIGURED,
      [SYNC_API_SCOPES_ON_BUILD_ENV]: flag,
    });
    expect(plan.action).toBe("sync");
  });

  test("names every missing required setting", () => {
    expect(
      planBuildScopeSync({
        [SYNC_API_SCOPES_ON_BUILD_ENV]: "true",
        SCHEMAVAULTS_API_SERVER_ID: "",
      }),
    ).toEqual({
      action: "fail",
      message: `${SYNC_API_SCOPES_ON_BUILD_ENV} is on, but SCHEMAVAULTS_API_SERVER_ID and SCHEMAVAULTS_AUTH_JWKS_ACCESS_PRIVATE_KEY are not set.`,
    });
    for (const key of API_SCOPE_SYNC_REQUIRED_ENV) {
      const plan = planBuildScopeSync({
        ...CONFIGURED,
        [key]: undefined,
        [SYNC_API_SCOPES_ON_BUILD_ENV]: "true",
      });
      expect(plan).toEqual({
        action: "fail",
        message: `${SYNC_API_SCOPES_ON_BUILD_ENV} is on, but ${key} is not set.`,
      });
    }
  });

  test("on Vercel, syncs from Production builds only", () => {
    const flagged = { ...CONFIGURED, [SYNC_API_SCOPES_ON_BUILD_ENV]: "true" };
    expect(planBuildScopeSync({ ...flagged, VERCEL_ENV: "production" }).action).toBe("sync");
    for (const vercelEnv of ["preview", "development"]) {
      expect(planBuildScopeSync({ ...flagged, VERCEL_ENV: vercelEnv })).toEqual({
        action: "skip",
        reason: `this is a Vercel ${vercelEnv} build; only Production builds sync the API scopes.`,
      });
    }
    // A preview build skips before it checks the settings it would need.
    expect(
      planBuildScopeSync({ [SYNC_API_SCOPES_ON_BUILD_ENV]: "true", VERCEL_ENV: "preview" })
        .action,
    ).toBe("skip");
  });

  test("passes the environment on, dropping empty optional settings", () => {
    const plan = planBuildScopeSync({
      ...CONFIGURED,
      [SYNC_API_SCOPES_ON_BUILD_ENV]: "true",
      SCHEMAVAULTS_AUTH_SERVER_URL: "",
      SCHEMAVAULTS_APP_ENVIRONMENT: "",
      PATH: "/usr/bin",
    });
    expect(plan).toEqual({
      action: "sync",
      env: {
        ...CONFIGURED,
        [SYNC_API_SCOPES_ON_BUILD_ENV]: "true",
        // The build builds for production, so production's auth server is
        // the default.
        SCHEMAVAULTS_APP_ENVIRONMENT: "production",
        PATH: "/usr/bin",
      },
    });
  });

  test("keeps the auth server and app environment a deployment names", () => {
    const plan = planBuildScopeSync({
      ...CONFIGURED,
      [SYNC_API_SCOPES_ON_BUILD_ENV]: "1",
      SCHEMAVAULTS_AUTH_SERVER_URL: "https://auth.acme.example",
      SCHEMAVAULTS_APP_ENVIRONMENT: "staging",
    });
    expect(plan.action === "sync" && plan.env).toMatchObject({
      SCHEMAVAULTS_AUTH_SERVER_URL: "https://auth.acme.example",
      SCHEMAVAULTS_APP_ENVIRONMENT: "staging",
    });
  });
});

describe("scripts/sync-api-scopes-on-build.ts", () => {
  const SCRIPT = resolve(import.meta.dir, "..", "sync-api-scopes-on-build.ts");
  // Run from an empty directory, so bun loads no .env file into the script.
  const emptyDir = mkdtempSync(join(tmpdir(), "scope-sync-on-build-"));
  afterAll(() => rmSync(emptyDir, { recursive: true, force: true }));

  /** This process's environment without any setting the script reads. */
  function baseEnv(): Record<string, string> {
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (value === undefined) continue;
      if (key.startsWith("SCHEMAVAULTS_") || key === SYNC_API_SCOPES_ON_BUILD_ENV || key === "VERCEL_ENV") {
        continue;
      }
      env[key] = value;
    }
    return env;
  }

  async function run(env: Record<string, string>) {
    const proc = Bun.spawn([process.execPath, SCRIPT], {
      cwd: emptyDir,
      env: { ...baseEnv(), ...env },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [exitCode, stdout, stderr] = await Promise.all([
      proc.exited,
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ]);
    return { exitCode, output: stdout + stderr };
  }

  test("does nothing, successfully, without the flag", async () => {
    const { exitCode, output } = await run({ ...CONFIGURED });
    expect(exitCode).toBe(0);
    expect(output).toContain("Not syncing api-scopes.json");
  });

  test("fails the build when opted in without the required settings", async () => {
    const { exitCode, output } = await run({ [SYNC_API_SCOPES_ON_BUILD_ENV]: "true" });
    expect(exitCode).toBe(1);
    expect(output).toContain("SCHEMAVAULTS_API_SERVER_ID and SCHEMAVAULTS_AUTH_JWKS_ACCESS_PRIVATE_KEY are not set");
  });

  test("runs the sync command, and fails the build when it fails", async () => {
    // The placeholder key is refused before any request is made (nor does
    // anything listen on port 9), so the sync fails without leaving the host.
    const { exitCode, output } = await run({
      ...CONFIGURED,
      [SYNC_API_SCOPES_ON_BUILD_ENV]: "true",
      SCHEMAVAULTS_APP_ENVIRONMENT: "development",
      SCHEMAVAULTS_AUTH_SERVER_URL: "http://127.0.0.1:9",
    });
    expect(output).toContain("auth-server-sdk sync-scopes --manifest ./api-scopes.json");
    // It ran in the repository root: the manifest was read and accepted, and
    // the command got as far as loading the key.
    expect(output).not.toContain("could not read");
    expect(output).not.toContain("invalid scope manifest");
    expect(output).toContain("SCHEMAVAULTS_AUTH_JWKS_ACCESS_PRIVATE_KEY");
    expect(exitCode).not.toBe(0);
    expect(output).toContain("The API scope sync failed");
  }, 60_000);
});
