import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const config = readFileSync("Version.xcconfig", "utf8");
const version = config.match(/^MARKETING_VERSION\s*=\s*(\S+)/m)?.[1];
const number = config.match(/^CURRENT_PROJECT_VERSION\s*=\s*(\S+)/m)?.[1];
const app = "build/App.xcarchive/Products/Applications/App.app";
const widget = app + "/PlugIns/InfantTimeWidget.appex";
const field = (dir, key) => execFileSync("plutil", ["-extract", key, "raw", dir + "/Info.plist"], { encoding: "utf8" }).trim();

for (const dir of [app, widget]) {
  assert.equal(field(dir, "CFBundleShortVersionString"), version, "Archive version differs from Version.xcconfig");
  assert.equal(field(dir, "CFBundleVersion"), number, "Archive build differs from Version.xcconfig");
}
assert.equal(field(app, "CFBundleIdentifier"), "com.infanttime.app");
assert.equal(field(widget, "CFBundleIdentifier"), "com.infanttime.app.widget");
const capacitor = JSON.parse(readFileSync(app + "/capacitor.config.json", "utf8"));
assert.equal(capacitor.server?.url, "https://infant-time.vercel.app");
assert.ok(readFileSync(app + "/public/widget-actions.js").length > 0);
execFileSync("codesign", ["--verify", "--deep", "--strict", app]);
console.log(`Verified iOS archive ${version} (${number})`);
