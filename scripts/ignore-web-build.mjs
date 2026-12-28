import { spawnSync } from "node:child_process";

// Vercel skips a build on exit 0. If the previous deployment isn't available
// locally (first deploy or shallow checkout), build to avoid missing changes.
const previous = process.env.VERCEL_GIT_PREVIOUS_SHA;
if (!/^[a-f0-9]{40}$/i.test(previous ?? "") || /^0+$/.test(previous)) process.exit(1);
const result = spawnSync("git", [
  "diff", "--quiet", previous, "HEAD", "--",
  "apps/web", "packages", "package.json", "package-lock.json", "tsconfig.base.json",
  "vercel.json", ".vercelignore", "scripts/ignore-web-build.mjs",
  ":(exclude)packages/widget/widgetAction.ts",
]);
process.exit(result.status === 0 ? 0 : 1);
