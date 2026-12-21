#!/usr/bin/env bun
import { execFileSync, execSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const PKG_PATH = resolve(ROOT, "package.json");
const WORKER_PKG_PATH = resolve(ROOT, "worker/package.json");
const CHANGELOG_PATH = resolve(ROOT, "CHANGELOG.md");

const run = (cmd: string, stdio: "pipe" | "inherit" = "pipe"): string =>
  (execSync(cmd, { cwd: ROOT, encoding: "utf-8", stdio }) ?? "").trim();
const fail = (msg: string): never => {
  console.error(`\x1b[31m✗ ${msg}\x1b[0m`);
  process.exit(1);
};
const info = (msg: string) => console.log(`\x1b[36m▸ ${msg}\x1b[0m`);
const ok = (msg: string) => console.log(`\x1b[32m✓ ${msg}\x1b[0m`);

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const versionArg = args.find((a) => a !== "--dry-run");

const pkg = JSON.parse(readFileSync(PKG_PATH, "utf-8"));
const currentVersion: string = pkg.version;
const [major, minor, patch] = currentVersion.split(".").map(Number);
if ([major, minor, patch].some((n) => Number.isNaN(n))) {
  fail(`Invalid current version: ${currentVersion}`);
}

const newVersion =
  !versionArg || versionArg === "patch"
    ? `${major}.${minor}.${patch + 1}`
    : versionArg === "minor"
      ? `${major}.${minor + 1}.0`
      : versionArg === "major"
        ? `${major + 1}.0.0`
        : /^\d+\.\d+\.\d+$/.test(versionArg)
          ? versionArg
          : fail(`Invalid version argument: ${versionArg}`);
const tag = `v${newVersion}`;

info(`${currentVersion} → ${newVersion} (tag: ${tag})`);
if (dryRun) info("[dry-run] No changes will be made.");
if (run("git status --porcelain") && !dryRun) {
  fail("Working tree is dirty. Commit or stash changes first.");
}

info("Updating package.json...");
if (!dryRun) {
  for (const path of [PKG_PATH, WORKER_PKG_PATH]) {
    const manifest = JSON.parse(readFileSync(path, "utf-8"));
    manifest.version = newVersion;
    writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
  }
}
ok(`package.json → ${newVersion}`);

info("Syncing lockfile (bun install)...");
if (!dryRun) {
  run("bun install", "inherit");
  run("bun install --cwd worker", "inherit");
}
ok("Lockfile synced");

info("Generating CHANGELOG entry...");
let lastTag = "";
try {
  lastTag = run("git describe --tags --abbrev=0 2>/dev/null");
} catch {
  // no tags yet
}
let commits = "";
try {
  commits = run(`git log ${lastTag ? `${lastTag}..HEAD` : "HEAD"} --oneline --no-decorate`);
} catch {
  // empty log
}
const lines = commits
  .split("\n")
  .filter(Boolean)
  .map((l) => `- ${l.replace(/^[a-f0-9]+ /, "")}`);
const today = new Date().toISOString().slice(0, 10);
const changelogEntry = `## v${newVersion} (${today})\n\n${lines.length ? lines.join("\n") : "- Version bump"}\n`;

if (!dryRun) {
  const existing = existsSync(CHANGELOG_PATH) ? readFileSync(CHANGELOG_PATH, "utf-8") : "";
  const headerEnd = existing.indexOf("\n");
  const nextContent =
    headerEnd !== -1
      ? `${existing.slice(0, headerEnd)}\n\n${changelogEntry}${existing.slice(headerEnd)}`
      : `# Changelog\n\n${changelogEntry}\n`;
  writeFileSync(CHANGELOG_PATH, nextContent);
}
ok("CHANGELOG.md updated");
if (dryRun) console.log(`\n--- CHANGELOG preview ---\n${changelogEntry}--- end preview ---\n`);

info(`Creating commit and tag ${tag}...`);
if (!dryRun) {
  run("git add package.json bun.lock worker/package.json worker/bun.lock CHANGELOG.md");
  run(`git commit -m "chore: release ${tag}"`);
  run(`git tag -a ${tag} -m "Release ${tag}"`);
}
ok(`Committed and tagged ${tag}`);

info("Pushing to remote...");
if (!dryRun) {
  run("git push origin main", "inherit");
  run(`git push origin ${tag}`, "inherit");
}
ok("Pushed");

info("Creating GitHub Release...");
if (!dryRun) {
  const notes = changelogEntry.split("\n").slice(2).join("\n").trim();
  const dir = mkdtempSync(resolve(tmpdir(), "firefly-release-"));
  const notesPath = resolve(dir, "notes.md");
  try {
    writeFileSync(notesPath, `${notes}\n`);
    execFileSync(
      "gh",
      ["release", "create", tag, "--verify-tag", "--title", tag, "--notes-file", notesPath],
      { cwd: ROOT, stdio: "inherit" },
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
ok(`GitHub Release ${tag} created`);
console.log(`\n\x1b[32m🎉 Release ${tag} ${dryRun ? "(dry-run)" : "complete"}!\x1b[0m\n`);
