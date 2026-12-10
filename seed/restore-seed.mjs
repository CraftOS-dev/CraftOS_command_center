#!/usr/bin/env node
// Restores the bundled data snapshot (seed/pb_data.tar.gz) into pb/pb_data.
// Run it AFTER cloning/installing and BEFORE the first `serve`, with the app stopped.
//
//   node seed/restore-seed.mjs            restore (refuses if a database already exists)
//   node seed/restore-seed.mjs --force    move an existing pb/pb_data aside, then restore
//
// The snapshot holds the whole database (accounts, records, settings) and the
// uploaded attachments. Credentials (.superuser, .agent-token) are NOT in it:
// pb-serve.mjs mints a fresh superuser for the new machine on first serve.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, renameSync, mkdirSync, copyFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const rootArg = process.argv.find((a) => a.startsWith("--root="));
const root = resolve(rootArg ? rootArg.slice(7) : join(here, ".."));
const force = process.argv.includes("--force");

const archive = join(root, "seed", "pb_data.tar.gz");
const shaFile = join(root, "seed", "pb_data.tar.gz.sha256");
const pbDir = join(root, "pb");
const dataDir = join(pbDir, "pb_data");

function die(msg, code = 1) {
  console.error("✗ " + msg);
  process.exit(code);
}

if (!existsSync(archive)) die(`missing ${archive}`);

if (existsSync(shaFile)) {
  const expected = readFileSync(shaFile, "utf8").trim().split(/\s+/)[0].toLowerCase();
  const actual = createHash("sha256").update(readFileSync(archive)).digest("hex");
  if (expected !== actual) die(`checksum mismatch (expected ${expected}, got ${actual}) - the archive is damaged`);
  console.log("✓ checksum ok");
}

if (existsSync(join(dataDir, "data.db"))) {
  if (!force) {
    die(
      "pb/pb_data already holds a database. Stop the app and re-run with --force to move it aside and restore the snapshot.",
      2,
    );
  }
  const aside = `${dataDir}.pre-restore-${Date.now()}`;
  renameSync(dataDir, aside);
  console.log(`ℹ existing database moved to ${aside}`);
}

mkdirSync(pbDir, { recursive: true });
// Relative archive path + cwd avoids drive-letter parsing problems in some tar builds.
const res = spawnSync("tar", ["-xzf", "../seed/pb_data.tar.gz"], { cwd: pbDir, stdio: "inherit" });
if (res.status !== 0) die("tar extraction failed (is `tar` on PATH?)");

if (!existsSync(join(dataDir, "data.db"))) die("restore finished but pb/pb_data/data.db is missing");

const wb = join(root, "seed", "workbook_import_state.json");
const wbTarget = join(root, "data", "workbook_import_state.json");
if (existsSync(wb) && !existsSync(wbTarget)) {
  mkdirSync(join(root, "data"), { recursive: true });
  copyFileSync(wb, wbTarget);
  console.log("✓ restored data/workbook_import_state.json");
}

console.log("✓ database snapshot restored into pb/pb_data. Now start the app: agent-app <app dir> serve");
