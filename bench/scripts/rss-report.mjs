// Preload (node --import): writes peak RSS and wall time of a benchmark run to bench/results/<name>/ops.json at exit.
import { writeFileSync } from "node:fs";
const t0 = Date.now();
process.on("exit", (code) => {
  const target = process.argv[2];
  const out = process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : "bench/results";
  try {
    writeFileSync(new URL(`../../${out}/${target}/ops.json`, import.meta.url), JSON.stringify({
      target, exitCode: code, wallSeconds: +((Date.now() - t0) / 1000).toFixed(1),
      peakRssMiB: Math.round(process.resourceUsage().maxRSS / 1024), node: process.version,
      execArgv: process.execArgv, command: `node ${process.execArgv.join(" ")} ${process.argv.slice(1).join(" ")}`,
    }, null, 2) + "\n");
  } catch (e) { console.error("rss-report: could not write ops.json", e); }
});
