/**
 * check-package installs a packed tarball into an empty project and loads it
 * the way OpenBot would: the default export must be the `wazoo` plugin with its
 * tools. The source tests cannot see a missing file, a wrong `exports` path, a
 * `workspace:` dependency or a dependency nobody declared.
 *
 * Usage: `node scripts/check-package.mjs <tarball>`.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import process from "node:process";

const expectedTools = [
  "search_world",
  "run_sparql",
  "import_turtle",
  "remember",
  "reindex_world",
];

/** run runs a command in a folder and returns its standard output. */
function run(cwd, command, args) {
  return execFileSync(command, args, {
    cwd,
    encoding: "utf8",
    shell: process.platform === "win32",
    stdio: ["ignore", "pipe", "inherit"],
  });
}

/** assertNoWorkspaceDependencies rejects `workspace:` specs in the manifest. */
function assertNoWorkspaceDependencies(tarball) {
  const manifest = JSON.parse(
    // Relative, because GNU tar reads `C:` in a Windows path as a remote host.
    run(dirname(tarball), "tar", [
      "-xOzf",
      basename(tarball),
      "package/package.json",
    ]),
  );
  for (const field of [
    "dependencies",
    "peerDependencies",
    "optionalDependencies",
  ]) {
    for (const [name, spec] of Object.entries(manifest[field] ?? {})) {
      if (String(spec).startsWith("workspace:")) {
        throw new Error(`${field}.${name} is ${spec}; npm cannot install it`);
      }
    }
  }
  return manifest;
}

const argument = process.argv[2];
if (!argument)
  throw new Error("usage: node scripts/check-package.mjs <tarball>");
const tarball = resolve(argument);
const manifest = assertNoWorkspaceDependencies(tarball);
const project = mkdtempSync(join(tmpdir(), "check-package-"));
try {
  writeFileSync(
    join(project, "package.json"),
    '{"private":true,"type":"module"}',
  );
  const flags = ["--legacy-peer-deps=false", "--no-audit", "--no-fund"];
  run(project, "npm", ["install", ...flags, tarball]);
  const probe = `
    const { default: plugin } = await import(${JSON.stringify(manifest.name)});
    console.log(JSON.stringify({ id: plugin.id, tools: Object.keys(plugin.tools ?? {}) }));
  `;
  writeFileSync(join(project, "probe.mjs"), probe);
  const loaded = JSON.parse(run(project, "node", ["probe.mjs"]));
  if (loaded.id !== "wazoo")
    throw new Error(`plugin id is ${loaded.id}, not wazoo`);
  const missing = expectedTools.filter((tool) => !loaded.tools.includes(tool));
  if (missing.length > 0)
    throw new Error(`missing tools: ${missing.join(", ")}`);
  console.log(
    `${manifest.name}@${manifest.version}: installs and loads as plugin "${loaded.id}" with ${loaded.tools.join(", ")}.`,
  );
} finally {
  rmSync(project, { recursive: true, force: true });
}
