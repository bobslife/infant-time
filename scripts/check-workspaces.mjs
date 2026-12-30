import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { join, relative, resolve } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const manifest = dir => JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));

test("each workspace uses declared packages and keeps relative imports inside its directory", () => {
  const dirs = ["apps/web", "apps/ios", ...readdirSync("packages").map(name => join("packages", name))];
  for (const dir of dirs) {
    const { dependencies, devDependencies } = manifest(dir);
    const declared = { ...dependencies, ...devDependencies };
    const files = dir === "apps/ios"
      ? ["capacitor.config.ts", "build-widget.mjs"]
      : readdirSync(dir, { recursive: true }).filter(file =>
          !/^(dist|node_modules)\//.test(file) && /\.tsx?$/.test(file));
    for (const file of files) {
      const path = join(dir, file);
      const imports = ts.preProcessFile(readFileSync(path, "utf8")).importedFiles;
      for (const { fileName } of imports) {
        if (fileName.startsWith(".")) {
          const target = resolve(path, "..", fileName);
          assert.ok(!relative(dir, target).startsWith(".."), path + " -> " + fileName);
        } else if (!fileName.startsWith("node:")) {
          const name = fileName.split("/").slice(0, fileName.startsWith("@") ? 2 : 1).join("/");
          assert.ok(declared[name], path + " needs " + name);
          assert.ok(!["@infant-time/web", "@infant-time/ios"].includes(name), path + " -> " + name);
        }
      }
    }
  }
});

test("web and widget share their profiles without changing public URLs", () => {
  for (const gender of ["boy", "girl"]) {
    const image = "images/default-profile-" + gender + ".png";
    assert.deepEqual(readFileSync("apps/web/public/" + image), readFileSync("packages/shared/" + image));
  }
});

test("the iOS update gate compares installed versions and opens the app's App Store page", async () => {
  const source = readFileSync("apps/web/src/lib/appUpdate.ts", "utf8");
  const { outputText } = ts.transpileModule(source.replaceAll("import.meta.env", "env"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  let platform = "ios";
  let version = "1.0.10";
  const modules = {
    "@capacitor/core": { Capacitor: { getPlatform: () => platform } },
    "@capacitor/app": { App: { getInfo: async () => ({ version }) } },
  };
  const env = {};
  const exports = {};
  runInNewContext(outputText, { exports, env, require: name => modules[name] });
  const { getInstalledAppVersion, getUpdateUrl, isVersionLessThan, MIN_SUPPORTED_APP_VERSION } = exports;

  assert.equal(MIN_SUPPORTED_APP_VERSION, "1.0.11");
  assert.equal(isVersionLessThan(await getInstalledAppVersion(), MIN_SUPPORTED_APP_VERSION), true);
  for (version of ["1.0.11", "1.0.12", "1.1.0"]) {
    assert.equal(isVersionLessThan(await getInstalledAppVersion(), MIN_SUPPORTED_APP_VERSION), false);
  }

  const appStoreUrl = "https://apps.apple.com/kr/app/id6767147432";
  assert.equal(getUpdateUrl(), appStoreUrl);
  env.VITE_IOS_APP_STORE_URL = " ";
  env.NEXT_PUBLIC_IOS_APP_STORE_URL = "";
  assert.equal(getUpdateUrl(), appStoreUrl);
  env.NEXT_PUBLIC_IOS_APP_STORE_URL = "https://apps.apple.com/us/app/id6767147432";
  assert.equal(getUpdateUrl(), env.NEXT_PUBLIC_IOS_APP_STORE_URL);
  env.VITE_IOS_APP_STORE_URL = appStoreUrl;
  assert.equal(getUpdateUrl(), appStoreUrl);

  platform = "web";
  assert.equal(await getInstalledAppVersion(), null);
  assert.equal(getUpdateUrl(), "https://infant-time.vercel.app/");
});
