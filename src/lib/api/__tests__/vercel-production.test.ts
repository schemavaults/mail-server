import { describe, expect, it } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { schedulerSecretScheme } from "../auth-schemes";
import { MAIL_SERVER_OPERATIONS } from "../operations";

// The official deployment's vercel.json, which only CI's publish job puts in
// place (.github/workflows/publish-production.yml). It lives outside the
// repository root because white-labelled deployments build this repository
// in their own Vercel projects and schedule their own cron jobs.
const REPOSITORY_ROOT = path.resolve(import.meta.dir, "../../../..");
const OFFICIAL_VERCEL_JSON = path.join(
  REPOSITORY_ROOT,
  ".github/vercel-production/vercel.json",
);

// Every file name Vercel reads its project configuration from.
const VERCEL_CONFIG_FILE_NAMES = [
  "vercel.json",
  "vercel.ts",
  "vercel.mts",
  "vercel.js",
  "vercel.mjs",
  "vercel.cjs",
  "vercel.toml",
  "now.json",
];

interface VercelCron {
  path: string;
  schedule: string;
}

function readOfficialCrons(): VercelCron[] {
  const config = JSON.parse(readFileSync(OFFICIAL_VERCEL_JSON, "utf8")) as {
    crons?: VercelCron[];
  };
  return config.crons ?? [];
}

describe("the official deployment's vercel.json", () => {
  it("is not at the repository root, where white-labelled deployments would pick it up", () => {
    const present = VERCEL_CONFIG_FILE_NAMES.filter((name) =>
      existsSync(path.join(REPOSITORY_ROOT, name)),
    );
    expect(present).toEqual([]);
  });

  it("schedules the push notification summaries daily at 22:00 UTC (5 PM EST)", () => {
    expect(readOfficialCrons()).toEqual([
      { path: "/api/cron/push-notification-summaries", schedule: "0 22 * * *" },
    ]);
  });

  it("only schedules operations that answer Vercel Cron's GET with the scheduler secret", () => {
    for (const cron of readOfficialCrons()) {
      const operation = MAIL_SERVER_OPERATIONS.find(
        (candidate) =>
          candidate.method === "get" && candidate.path === cron.path,
      );
      expect(operation, `GET ${cron.path}`).toBeDefined();
      if (operation?.auth.type !== "required") {
        throw new Error(`GET ${cron.path} does not require authentication`);
      }
      expect(operation.auth.schemes.map((scheme) => scheme.name)).toContain(
        schedulerSecretScheme.name,
      );
    }
  });
});
