import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { join, relative, resolve } from "node:path";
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
