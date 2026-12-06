import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

/** A real git repository in a temporary directory. No mocks: every test drives the real git executable. */
export class TestRepo {
  readonly dir: string;
  private constructor(dir: string) { this.dir = dir; }

  static init(): TestRepo {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "impactgraph-test-")));
    const r = new TestRepo(dir);
    r.git("init", "-q", "-b", "main");
    r.git("config", "user.email", "test@example.invalid");
    r.git("config", "user.name", "Test");
    r.git("config", "commit.gpgsign", "false");
    r.git("config", "core.autocrlf", "false");
    return r;
  }

  git(...args: string[]): string {
    const r = spawnSync("git", args, { cwd: this.dir, encoding: "utf8", env: { ...process.env, LC_ALL: "C" } });
    if (r.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${r.stderr}`);
    return r.stdout.trim();
  }

  write(rel: string, content: string | Buffer): void {
    const p = join(this.dir, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, content);
  }

  read(rel: string): string { return readFileSync(join(this.dir, rel), "utf8"); }

  remove(rel: string): void { rmSync(join(this.dir, rel), { force: true }); }

  commitAll(message: string): string {
    this.git("add", "-A");
    this.git("commit", "-q", "-m", message);
    return this.git("rev-parse", "HEAD");
  }

  cleanup(): void { rmSync(this.dir, { recursive: true, force: true }); }
}

export function lines(n: number, prefix = "line"): string {
  return Array.from({ length: n }, (_, i) => `${prefix} ${i + 1}`).join("\n") + "\n";
}
