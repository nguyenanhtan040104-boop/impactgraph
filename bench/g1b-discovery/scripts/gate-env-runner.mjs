// Gate environment attempt helpers (lock 3.3a, 3.3b, O2, R1; DECISIONS row ec). No ImpactGraph import. Never overwrites.
// Usage:
//   node gate-env-runner.mjs install --attempt-dir DIR --clone DIR --bun <path-to-bun>
//        Runs `bun install --frozen-lockfile` in --clone, writes install-stdout.txt, install-stderr.txt, install-record.json.
//   node gate-env-runner.mjs build --attempt-dir DIR --clone DIR --bun <path-to-bun> [--packages @vendure/common,@vendure/core,@vendure/testing]
//        Builds the required workspace packages, writes build-stdout.txt, build-stderr.txt, build-record.json.
//   node gate-env-runner.mjs record-coverage --attempt-dir DIR --command TEXT --started ISO --finished ISO --exit-code N --outputs rel1,rel2,...
//        Hashes each listed file relative to --attempt-dir and writes coverage-record.json (matching gate-attempt.mjs FILES.coverage).
//   node gate-env-runner.mjs delete-dist --attempt-dir DIR --clone DIR
//        Lock 3.3a step 4: deletes ONLY <clone>/packages/core/dist and writes dist-deleted-listing.json with sorted paths, sizes and time.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { args, ordinalCompare, sha256, writeNew } from "./lib.mjs";

const attemptInfo = (dir) => {
  const openPath = join(dir, "attempt-open.json");
  if (!existsSync(openPath)) throw new Error(`attempt is not open (missing ${openPath})`);
  if (existsSync(join(dir, "attempt-closed.json"))) throw new Error(`attempt is already closed: ${dir}`);
  const open = JSON.parse(readFileSync(openPath, "utf8"));
  if (!Number.isInteger(open.attempt) || open.attempt < 1) throw new Error("invalid attempt-open.json");
  return open;
};

function parsePackageCount(stdout, stderr) {
  const text = `${stdout}\n${stderr}`;
  const m = /(\d+)\s+packages?\s+(?:installed|checked)/i.exec(text) || /installed\s+(\d+)\s+packages?/i.exec(text);
  if (m) return Number(m[1]);
  // If frozen install reports "Checked N installs" or "Already up to date", fall back to counting bun.lock packages if readable or null.
  return null;
}

export function listTreeRelative(rootDir) {
  const out = [];
  const walk = (d, prefix) => {
    for (const ent of readdirSync(d)) {
      const full = join(d, ent);
      const rel = prefix === "" ? ent : `${prefix}/${ent}`;
      const st = statSync(full);
      if (st.isDirectory()) walk(full, rel);
      else out.push({ path: rel, size: st.size });
    }
  };
  if (existsSync(rootDir)) walk(rootDir, "");
  return out.sort((x, y) => ordinalCompare(x.path, y.path));
}

export function runInstall({ attemptDir, cloneDir, bunPath }) {
  const open = attemptInfo(attemptDir);
  const clone = resolve(cloneDir);
  const cmdStr = "bun install --frozen-lockfile";
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const p = spawnSync(bunPath, ["install", "--frozen-lockfile"], { cwd: clone, encoding: "utf8", maxBuffer: 1 << 28 });
  const finishedAt = new Date().toISOString();
  const durationSeconds = Math.round(((Date.now() - t0) / 1000) * 100) / 100;
  const stdout = p.stdout ?? "", stderr = p.stderr ?? "";
  writeNew(join(attemptDir, "install-stdout.txt"), stdout);
  writeNew(join(attemptDir, "install-stderr.txt"), stderr);
  const exitCode = p.status ?? 1;
  let packageCount = parsePackageCount(stdout, stderr);
  if (packageCount === null) {
    // Count installed workspace node_modules directories if bun printed "Already up to date" without a numeric count.
    const nm = join(clone, "node_modules", ".bun");
    if (existsSync(nm)) packageCount = readdirSync(nm).length;
    else packageCount = 0;
  }
  const rec = {
    kind: "install-record",
    attempt: open.attempt,
    command: cmdStr,
    exitCode,
    startedAt,
    finishedAt,
    durationSeconds,
    packageCount,
    stdoutSha256: sha256(readFileSync(join(attemptDir, "install-stdout.txt"))),
    stderrSha256: sha256(readFileSync(join(attemptDir, "install-stderr.txt"))),
  };
  writeNew(join(attemptDir, "install-record.json"), JSON.stringify(rec, null, 2));
  return rec;
}

export function runBuild({ attemptDir, cloneDir, bunPath, packages }) {
  const open = attemptInfo(attemptDir);
  const clone = resolve(cloneDir);
  const pkgList = (packages ?? ["@vendure/common", "@vendure/core", "@vendure/testing"]).map((s) => s.trim()).filter(Boolean);
  if (pkgList.length === 0) throw new Error("packages list must not be empty");
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const steps = [];
  let combinedOut = "", combinedErr = "";
  let exitCode = 0;
  for (const pkg of pkgList) {
    const argv = ["--filter", pkg, "build"];
    const sStart = new Date().toISOString();
    const st0 = Date.now();
    const p = spawnSync(bunPath, argv, { cwd: clone, encoding: "utf8", maxBuffer: 1 << 28 });
    const sEnd = new Date().toISOString();
    const code = p.status ?? 1;
    combinedOut += `=== bun ${argv.join(" ")} ===\n${p.stdout ?? ""}\n`;
    combinedErr += `=== bun ${argv.join(" ")} ===\n${p.stderr ?? ""}\n`;
    steps.push({ package: pkg, command: `bun ${argv.join(" ")}`, exitCode: code, startedAt: sStart, finishedAt: sEnd, durationSeconds: Math.round(((Date.now() - st0) / 1000) * 100) / 100 });
    if (code !== 0) { exitCode = code; break; }
  }
  const finishedAt = new Date().toISOString();
  const durationSeconds = Math.round(((Date.now() - t0) / 1000) * 100) / 100;
  writeNew(join(attemptDir, "build-stdout.txt"), combinedOut);
  writeNew(join(attemptDir, "build-stderr.txt"), combinedErr);
  const rec = {
    kind: "build-record",
    attempt: open.attempt,
    packagesBuilt: pkgList,
    commands: steps.map((s) => s.command).join(" ; "),
    exitCode,
    startedAt,
    finishedAt,
    durationSeconds,
    steps,
    stdoutSha256: sha256(readFileSync(join(attemptDir, "build-stdout.txt"))),
    stderrSha256: sha256(readFileSync(join(attemptDir, "build-stderr.txt"))),
  };
  writeNew(join(attemptDir, "build-record.json"), JSON.stringify(rec, null, 2));
  return rec;
}

export function recordCoverage({ attemptDir, command, startedAt, finishedAt, exitCode, outputPaths }) {
  const open = attemptInfo(attemptDir);
  if (!Array.isArray(outputPaths) || outputPaths.length === 0) throw new Error("record-coverage requires at least one output path");
  const outputs = outputPaths.map((rel) => {
    const clean = rel.replace(/\\/g, "/");
    const full = join(attemptDir, clean);
    if (!existsSync(full)) throw new Error(`coverage output missing: ${full}`);
    return { path: clean, sha256: sha256(readFileSync(full)) };
  }).sort((x, y) => ordinalCompare(x.path, y.path));
  const rec = {
    kind: "coverage-record",
    attempt: open.attempt,
    command,
    exitCode: Number(exitCode),
    startedAt,
    finishedAt,
    outputs,
  };
  writeNew(join(attemptDir, "coverage-record.json"), JSON.stringify(rec, null, 2));
  return rec;
}

export function deleteCoreDist({ attemptDir, cloneDir }) {
  const open = attemptInfo(attemptDir);
  const clone = resolve(cloneDir);
  const distDir = resolve(clone, "packages", "core", "dist");
  if (basename(distDir) !== "dist" || !distDir.replace(/\\/g, "/").endsWith("/packages/core/dist")) {
    throw new Error(`refusing to delete unexpected path: ${distDir}`);
  }
  const existed = existsSync(distDir);
  const files = existed ? listTreeRelative(distDir) : [];
  const deletedAt = new Date().toISOString();
  if (existed) rmSync(distDir, { recursive: true, force: false });
  if (existsSync(distDir)) throw new Error(`packages/core/dist still exists after deletion: ${distDir}`);
  const listing = {
    kind: "dist-deleted-listing",
    attempt: open.attempt,
    target: "packages/core/dist",
    existedBeforeDelete: existed,
    deletedAt,
    fileCount: files.length,
    files,
  };
  const text = JSON.stringify(listing, null, 2);
  writeNew(join(attemptDir, "dist-deleted-listing.json"), text);
  return { ...listing, listingSha256: sha256(readFileSync(join(attemptDir, "dist-deleted-listing.json"))) };
}

if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("gate-env-runner.mjs")) {
  const a = args(), cmd = a._[0];
  try {
    if (cmd === "install") {
      for (const k of ["attempt-dir", "clone", "bun"]) if (typeof a[k] !== "string") throw new Error(`missing --${k}`);
      const r = runInstall({ attemptDir: resolve(a["attempt-dir"]), cloneDir: resolve(a.clone), bunPath: a.bun });
      console.log(JSON.stringify(r));
      process.exit(r.exitCode === 0 ? 0 : 2);
    } else if (cmd === "build") {
      for (const k of ["attempt-dir", "clone", "bun"]) if (typeof a[k] !== "string") throw new Error(`missing --${k}`);
      const pkgs = typeof a.packages === "string" ? a.packages.split(",") : undefined;
      const r = runBuild({ attemptDir: resolve(a["attempt-dir"]), cloneDir: resolve(a.clone), bunPath: a.bun, packages: pkgs });
      console.log(JSON.stringify({ kind: r.kind, attempt: r.attempt, exitCode: r.exitCode, durationSeconds: r.durationSeconds, packagesBuilt: r.packagesBuilt }));
      process.exit(r.exitCode === 0 ? 0 : 2);
    } else if (cmd === "record-coverage") {
      for (const k of ["attempt-dir", "command", "started", "finished", "exit-code", "outputs"]) if (a[k] === undefined || a[k] === true) throw new Error(`missing --${k}`);
      const r = recordCoverage({ attemptDir: resolve(a["attempt-dir"]), command: String(a.command), startedAt: String(a.started), finishedAt: String(a.finished), exitCode: Number(a["exit-code"]), outputPaths: String(a.outputs).split(",").filter(Boolean) });
      console.log(JSON.stringify({ kind: r.kind, attempt: r.attempt, exitCode: r.exitCode, outputCount: r.outputs.length }));
    } else if (cmd === "delete-dist") {
      for (const k of ["attempt-dir", "clone"]) if (typeof a[k] !== "string") throw new Error(`missing --${k}`);
      const r = deleteCoreDist({ attemptDir: resolve(a["attempt-dir"]), cloneDir: resolve(a.clone) });
      console.log(JSON.stringify({ kind: r.kind, attempt: r.attempt, existedBeforeDelete: r.existedBeforeDelete, fileCount: r.fileCount, deletedAt: r.deletedAt, listingSha256: r.listingSha256 }));
    } else {
      throw new Error("usage: install | build | record-coverage | delete-dist");
    }
  } catch (e) { console.error("Error: " + e.message); process.exit(1); }
}
