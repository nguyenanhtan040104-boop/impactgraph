import { spawnSync } from "node:child_process";

/** The Windows 8.3 short form of an existing path, or null where there is none (other systems, or 8.3 names disabled). */
export function shortPath(p: string): string | null {
  if (process.platform !== "win32") return null;
  const r = spawnSync("cmd.exe", ["/d", "/s", "/c", `for %I in ("${p}") do @echo %~sI`], { encoding: "utf8", windowsVerbatimArguments: true });
  const s = r.status === 0 ? r.stdout.trim() : "";
  return s !== "" && s.toLowerCase() !== p.toLowerCase() ? s : null;
}
