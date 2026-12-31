import { expect, onTestFinished } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const projectRoot = path.resolve(import.meta.dirname, "../..");

export const runNode = (args: string[], cwd: string) =>
  spawnSync(process.execPath, args, {
    cwd,
    encoding: "utf8",
  });

export const createWorkdir = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "netlify-ts-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

export function compileTypes(workdir: string, args: string[]) {
  const compiler = runNode(
    [fileURLToPath(import.meta.resolve("typescript/bin/tsc")), "--strict", ...args],
    workdir,
  );

  expect(compiler.status, compiler.stdout + compiler.stderr).toBe(0);
}

export function checkTypes(workdir: string) {
  compileTypes(workdir, ["--noEmit", "--skipLibCheck", "types.ts"]);
}
