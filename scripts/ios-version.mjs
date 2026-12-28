import { readFileSync, writeFileSync } from "node:fs";

const file = new URL("../apps/ios/Version.xcconfig", import.meta.url);
const [version, build, ...extra] = process.argv.slice(2);
if (!version) {
  console.log(readFileSync(file, "utf8").trim());
} else {
  if (!/^\d+\.\d+\.\d+$/.test(version) || !/^[1-9]\d*$/.test(build ?? "") || extra.length) {
    throw new Error("Usage: npm run version:ios -- 1.0.11 1");
  }
  writeFileSync(file, `MARKETING_VERSION = ${version}\nCURRENT_PROJECT_VERSION = ${build}\n`);
  console.log(`iOS ${version} (${build})`);
}
