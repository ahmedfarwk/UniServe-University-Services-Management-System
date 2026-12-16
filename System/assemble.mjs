#!/usr/bin/env node
/**
 * Rebuilds the runnable UniServe project from the three module folders.
 *
 *   node System/assemble.mjs <empty-target-folder>            all three modules (the normal case)
 *   node System/assemble.mjs <empty-target-folder> --partial  allow modules not uploaded yet
 *   node System/assemble.mjs --verify                         check staged files against MODULE-FILES.txt
 *   node System/assemble.mjs --verify --module 02             check one module only
 *
 * Each module folder holds its files at the paths they have in the project, plus MODULE.md and
 * MODULE-FILES.txt (never copied). The target receives every module's files, then the shared
 * "System Information" and "Diagrams" folders. Nothing is written until every check has passed,
 * and no existing file is ever overwritten.
 *
 * Needs Node.js 22 or later and no packages. Exit code 0 means success; anything else means stop.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SYSTEM_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.dirname(SYSTEM_DIR);
const MODULES = ["01-Core-System", "02-Student-Staff-Portal", "03-Admin-Portal"];
const SHARED = ["System Information", "Diagrams"];
const MODULE_OWN_FILES = new Set(["MODULE.md", "MODULE-FILES.txt"]);

class Stop extends Error {}
const stop = (message) => {
  throw new Stop(message);
};

/** A path from a manifest or a folder walk must stay inside its folder. */
function checkSafe(rel, where) {
  const bad =
    rel === "" ||
    rel.includes("\\") ||
    rel.includes("\0") ||
    rel.startsWith("/") ||
    /^[A-Za-z]:/.test(rel) ||
    rel.split("/").some((part) => part === "" || part === "." || part === "..");
  if (bad) stop(`Unsafe path in ${where}: "${rel}"`);
}

function readManifest(moduleName) {
  const file = path.join(SYSTEM_DIR, moduleName, "MODULE-FILES.txt");
  if (!fs.existsSync(file)) stop(`Missing ${moduleName}/MODULE-FILES.txt`);
  const entries = new Map();
  for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    if (raw === "" || raw.startsWith("#")) continue;
    const tab = raw.indexOf("\t");
    if (tab !== 40 || !/^[0-9a-f]{40}$/.test(raw.slice(0, 40))) {
      stop(`Malformed line in ${moduleName}/MODULE-FILES.txt: "${raw}"`);
    }
    const rel = raw.slice(41);
    checkSafe(rel, `${moduleName}/MODULE-FILES.txt`);
    if (MODULE_OWN_FILES.has(rel)) stop(`${moduleName}/MODULE-FILES.txt lists its own control file "${rel}"`);
    if (entries.has(rel)) stop(`Path listed twice in ${moduleName}/MODULE-FILES.txt: "${rel}"`);
    entries.set(rel, raw.slice(0, 40));
  }
  return entries;
}

/** Every file under dir, as forward-slash paths. Links are refused: they could point anywhere. */
function walk(dir, where, skipTopLevel = new Set()) {
  const files = [];
  const visit = (abs, rel) => {
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (!rel && skipTopLevel.has(entry.name)) continue;
      const childAbs = path.join(abs, entry.name);
      const stat = fs.lstatSync(childAbs);
      if (stat.isSymbolicLink()) stop(`Link found in ${where}: "${childRel}". Replace it with the real file.`);
      if (stat.isDirectory()) visit(childAbs, childRel);
      else if (stat.isFile()) {
        checkSafe(childRel, where);
        files.push(childRel);
      } else stop(`Unsupported entry in ${where}: "${childRel}"`);
    }
  };
  visit(dir, "");
  return files;
}

function isInside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function plan({ partial }) {
  const copies = []; // { from, to, source }
  const seen = new Map(); // lower-case project path -> source
  const add = (from, rel, source) => {
    const key = rel.toLowerCase(); // Windows and macOS treat these names as the same file
    if (seen.has(key)) stop(`Duplicate path "${rel}" in ${source} and ${seen.get(key)}`);
    seen.set(key, source);
    copies.push({ from, to: rel, source });
  };
  const report = [];
  for (const moduleName of MODULES) {
    const dir = path.join(SYSTEM_DIR, moduleName);
    if (!fs.existsSync(dir)) stop(`Missing module folder System/${moduleName}`);
    const expected = readManifest(moduleName);
    const present = walk(dir, `System/${moduleName}`, MODULE_OWN_FILES);
    const presentSet = new Set(present);
    const extra = present.filter((p) => !expected.has(p));
    const missing = [...expected.keys()].filter((p) => !presentSet.has(p));
    if (extra.length) {
      stop(
        `System/${moduleName} has ${extra.length} file(s) not in its MODULE-FILES.txt, for example:\n  ` +
          extra.slice(0, 10).join("\n  ") +
          "\nRemove them (node_modules, .next and .env never belong here) or add them to the manifest.",
      );
    }
    if (present.length === 0 && partial) {
      report.push(`${moduleName}: not uploaded yet (skipped, --partial)`);
      continue;
    }
    if (missing.length) {
      stop(
        `System/${moduleName} is missing ${missing.length} of ${expected.size} file(s), for example:\n  ` +
          missing.slice(0, 10).join("\n  "),
      );
    }
    for (const rel of present) add(path.join(dir, ...rel.split("/")), rel, `System/${moduleName}`);
    report.push(`${moduleName}: ${present.length} files`);
  }
  for (const shared of SHARED) {
    const dir = path.join(REPO_ROOT, shared);
    if (!fs.existsSync(dir)) stop(`Missing shared folder "${shared}"`);
    const files = walk(dir, shared);
    for (const rel of files) add(path.join(dir, ...rel.split("/")), `${shared}/${rel}`, shared);
    report.push(`${shared}: ${files.length} files`);
  }
  return { copies, report };
}

function assemble(targetArg, options) {
  const target = path.resolve(targetArg);
  if (isInside(target, REPO_ROOT)) stop("The target folder must be outside this repository.");
  if (isInside(REPO_ROOT, target)) stop("The target folder must not contain this repository.");
  if (fs.existsSync(target)) {
    if (!fs.statSync(target).isDirectory()) stop(`The target is not a folder: ${target}`);
    if (fs.readdirSync(target).length > 0) stop(`The target folder is not empty: ${target}`);
  }
  const { copies, report } = plan(options); // every check runs before anything is written
  fs.mkdirSync(target, { recursive: true });
  for (const { from, to } of copies) {
    const dest = path.join(target, ...to.split("/"));
    if (!isInside(dest, target)) stop(`Refusing to write outside the target: "${to}"`);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(from, dest, fs.constants.COPYFILE_EXCL); // fails rather than overwrite
  }
  console.log(report.map((line) => `  ${line}`).join("\n"));
  console.log(`Assembled ${copies.length} files into ${target}`);
  console.log("Next: cd into it, npm ci, copy .env.example to .env and fill it in, then npx prisma generate.");
}

function verify(onlyModule) {
  const modules = onlyModule ? MODULES.filter((m) => m.startsWith(onlyModule)) : MODULES;
  if (modules.length === 0) stop(`No module matches "${onlyModule}"`);
  let problems = 0;
  for (const moduleName of modules) {
    const expected = readManifest(moduleName);
    const prefix = `System/${moduleName}/`;
    const out = execFileSync("git", ["ls-files", "-s", "-z", "--", prefix], { cwd: REPO_ROOT });
    const staged = new Map();
    for (const line of out.toString("utf8").split("\0")) {
      if (!line) continue;
      const [meta, file] = line.split("\t");
      const rel = file.slice(prefix.length);
      if (!MODULE_OWN_FILES.has(rel)) staged.set(rel, meta.split(" ")[1]);
    }
    if (staged.size === 0) {
      console.log(`${moduleName}: not uploaded yet`);
      continue;
    }
    const missing = [...expected.keys()].filter((p) => !staged.has(p));
    const extra = [...staged.keys()].filter((p) => !expected.has(p));
    const changed = [...expected].filter(([p, id]) => staged.has(p) && staged.get(p) !== id).map(([p]) => p);
    const count = missing.length + extra.length + changed.length;
    problems += count;
    console.log(
      `${moduleName}: ${staged.size} staged, ${missing.length} missing, ${extra.length} extra, ${changed.length} changed`,
    );
    for (const [label, list] of [["missing", missing], ["extra", extra], ["changed", changed]]) {
      for (const p of list.slice(0, 10)) console.log(`  ${label}: ${p}`);
    }
  }
  if (problems) stop(`Verification failed: ${problems} problem(s). Nothing should be committed yet.`);
  console.log("Verification passed.");
}

try {
  const args = process.argv.slice(2);
  if (args.includes("--verify")) {
    const i = args.indexOf("--module");
    verify(i >= 0 ? args[i + 1] : undefined);
  } else {
    const target = args.find((a) => !a.startsWith("--"));
    const unknown = args.filter((a) => a.startsWith("--") && a !== "--partial");
    if (!target || unknown.length) {
      stop("Usage: node System/assemble.mjs <empty-target-folder> [--partial] | --verify [--module 02]");
    }
    assemble(target, { partial: args.includes("--partial") });
  }
} catch (error) {
  if (error instanceof Stop) {
    console.error(`STOPPED: ${error.message}`);
    process.exit(1);
  }
  throw error;
}
