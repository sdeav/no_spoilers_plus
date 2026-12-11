// Packages the built extensions with web-ext. The Gecko XPI is unsigned.
import { execFileSync } from "node:child_process";
import { copyFileSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BROWSERS, shipsSourceFile } from "./build.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));
// Run the JS entry with node directly, so it also works on Windows (no shell shim).
const webExt = path.join(ROOT, "node_modules", "web-ext", "bin", "web-ext.js");

function filesUnder(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)));
}

const sourceFiles = filesUnder(path.join(ROOT, "src"));
for (const browser of BROWSERS) {
  const expectedFiles = new Set(sourceFiles.filter((file) => shipsSourceFile(browser, file)));
  for (const file of ["LICENSE", "manifest.json", path.join("core", "platforms.generated.js")]) {
    expectedFiles.add(file);
  }
  if (browser === "chrome") expectedFiles.add(path.join("background", "service-worker.js"));
  const sourceDir = path.join("dist", browser);
  const actualFiles = new Set(filesUnder(path.join(ROOT, sourceDir)));
  const unexpected = [...actualFiles.difference(expectedFiles), ...expectedFiles.difference(actualFiles)];
  if (unexpected.length) {
    throw new Error(`Unexpected or missing files in ${sourceDir}: ${unexpected.join(", ")}. Build into a fresh dist directory before packaging.`);
  }

  const archive = `no-spoiler-${browser}-${version}.zip`;
  execFileSync(
    process.execPath,
    [
      webExt,
      "build",
      "--source-dir", sourceDir,
      "--artifacts-dir", "dist",
      "--filename", archive,
      "--overwrite-dest",
    ],
    { cwd: ROOT, stdio: "inherit" },
  );
  if (browser === "firefox") {
    copyFileSync(path.join(ROOT, "dist", archive), path.join(ROOT, "dist", `no-spoilers-plus-${version}-unsigned.xpi`));
  }
}
