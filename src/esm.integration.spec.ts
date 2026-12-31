import { describe, expect, it } from "vitest";
import { mkdirSync, symlinkSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { projectRoot, runNode, createWorkdir, compileTypes } from "./test/integration.js";

describe("ESM package", () => {
  it("exposes the package through ESM exports", () => {
    const result = runNode(
      [
        "--input-type=module",
        "-e",
        "import createNetlifyTypes from 'netlify-ts'; console.log(typeof createNetlifyTypes);",
      ],
      projectRoot,
    );

    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe("function");
  });

  it("compiles and runs the README example through the package default export", () => {
    const workdir = createWorkdir();
    const readme = readFileSync(path.join(projectRoot, "README.md"), "utf8");
    const section = readme.split("### Config object")[1].split("# Options")[0];
    const [example, expected] = Array.from(
      section.matchAll(/```ts\n([\s\S]*?)```/g),
      (match) => match[1],
    );
    mkdirSync(path.join(workdir, "node_modules"));
    symlinkSync(projectRoot, path.join(workdir, "node_modules", "netlify-ts"), "junction");
    writeFileSync(path.join(workdir, "example.mts"), example);
    compileTypes(workdir, ["--module", "NodeNext", "--target", "ES2022", "example.mts"]);
    const result = runNode(["example.mjs"], workdir);

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.trim()).toBe("/* eslint-disable */\n" + expected.trim());
  });
});
