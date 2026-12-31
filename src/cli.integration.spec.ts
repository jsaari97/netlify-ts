import { describe, expect, it } from "vitest";
import {
  linkSync,
  symlinkSync,
  copyFileSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  lstatSync,
} from "node:fs";
import path from "node:path";
import createNetlifyTypes from "./index.js";
import { projectRoot, runNode, createWorkdir, checkTypes } from "./test/integration.js";

const runScript = path.resolve(projectRoot, "bin/run.js");
const configPath = path.join(projectRoot, "kitchen-sink.yml");

describe("CLI integration", () => {
  it("uses the default output path and passes naming options to the generator", () => {
    const workdir = createWorkdir();
    const result = runNode([runScript, configPath, "--capitalize", "--delimiter=__"], workdir);

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.trim()).toBe("Generated TypeScript types.");
    expect(result.stderr).toBe("");
    expect(readFileSync(path.join(workdir, "netlify-types.ts"), "utf8")).toBe(
      createNetlifyTypes(configPath, { capitalize: true, delimiter: "__" }),
    );
  });

  it("generates TypeScript that compiles without errors", () => {
    const workdir = createWorkdir();
    const result = runNode([runScript, configPath, "types.ts"], workdir);

    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(path.join(workdir, "types.ts"), "utf8")).toBe(
      createNetlifyTypes(configPath),
    );

    checkTypes(workdir);
  });

  it.each([
    ["--label", true],
    ["--no-label", false],
  ] as const)("matches the API output with %s", (flag, label) => {
    const workdir = createWorkdir();
    const result = runNode([runScript, configPath, "types.ts", flag], workdir);

    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(path.join(workdir, "types.ts"), "utf8")).toBe(
      createNetlifyTypes(configPath, { label }),
    );
  });

  it.each(["same path", "hard link", "symbolic link"])(
    "protects the input file when the output uses the %s",
    (mode) => {
      const workdir = createWorkdir();
      const input = path.join(workdir, "config.yml");
      const output = mode === "same path" ? input : path.join(workdir, "types.ts");
      copyFileSync(configPath, input);
      if (mode === "hard link") linkSync(input, output);
      if (mode === "symbolic link") symlinkSync(input, output);

      const result = runNode([runScript, "config.yml", output], workdir);

      expect(readFileSync(input)).toEqual(readFileSync(configPath));
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("overwrite the input file");
    },
  );

  it("writes through a directory symlink with a period in its name", () => {
    const workdir = createWorkdir();
    const directory = path.join(workdir, "generated");
    const link = path.join(workdir, "generated.types");
    mkdirSync(directory);
    symlinkSync(directory, link, "dir");

    const result = runNode([runScript, configPath, link], workdir);

    expect(result.status, result.stderr).toBe(0);
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(readFileSync(path.join(directory, "netlify-types.ts"), "utf8")).toBe(
      createNetlifyTypes(configPath),
    );
  });

  it("replaces an output file symlink instead of overwriting its target", () => {
    const workdir = createWorkdir();
    const victim = path.join(workdir, "victim.txt");
    const output = path.join(workdir, "types.ts");
    writeFileSync(victim, "ORIGINAL");
    symlinkSync(victim, output);

    const result = runNode([runScript, configPath, "types.ts"], workdir);

    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(victim, "utf8")).toBe("ORIGINAL");
    expect(lstatSync(output).isSymbolicLink()).toBe(false);
    expect(readFileSync(output, "utf8")).toBe(createNetlifyTypes(configPath));
  });

  it("reports a missing input file and exits with an error", () => {
    const workdir = createWorkdir();
    const result = runNode([runScript, "missing.yml", "types.ts"], workdir);

    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("missing.yml");
    expect(result.status).toBe(1);
    expect(existsSync(path.join(workdir, "types.ts"))).toBe(false);
  });

  it("reports invalid YAML and exits with an error", () => {
    const workdir = createWorkdir();
    writeFileSync(path.join(workdir, "invalid.yml"), "collections: [");
    const result = runNode([runScript, "invalid.yml", "types.ts"], workdir);

    expect(result.stderr).toContain("collections: [");
    expect(result.status).toBe(1);
    expect(existsSync(path.join(workdir, "types.ts"))).toBe(false);
  });

  it("escapes terminal control characters in error output", () => {
    const workdir = createWorkdir();
    writeFileSync(
      path.join(workdir, "config.yml"),
      'collections:\n  - name: "\u001b]52;c;ZWV2aWw="\n',
    );
    const result = runNode([runScript, "config.yml", "types.ts"], workdir);

    expect(result.status).toBe(1);
    expect(result.stderr).not.toContain("\u001b");
    expect(result.stderr).toContain("\\u001b");
  });

  it("writes the default file inside an existing directory with a period", () => {
    const workdir = createWorkdir();
    const directory = path.join(workdir, "generated.v4");
    mkdirSync(directory);
    const result = runNode([runScript, configPath, directory], workdir);

    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(path.join(directory, "netlify-types.ts"), "utf8")).toBe(
      createNetlifyTypes(configPath),
    );
  });

  it("exits with an error when a directory blocks the default output file", () => {
    const workdir = createWorkdir();
    mkdirSync(path.join(workdir, "netlify-types.ts"));
    const result = runNode([runScript, configPath, "."], workdir);

    expect(result.stderr).toContain("netlify-types.ts");
    expect(result.status).toBe(1);
  });

  it("fails with a clear error when build output is missing", () => {
    const workdir = createWorkdir();
    const bindir = path.join(workdir, "bin");

    mkdirSync(bindir, { recursive: true });
    copyFileSync(runScript, path.join(bindir, "run.js"));

    const result = runNode([path.join(bindir, "run.js")], workdir);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Build output not found.");
  });

  it("loads and executes lib/cli.js from the bin entrypoint", () => {
    const workdir = createWorkdir();
    const bindir = path.join(workdir, "bin");
    const libdir = path.join(workdir, "lib");

    mkdirSync(bindir, { recursive: true });
    mkdirSync(libdir, { recursive: true });

    copyFileSync(runScript, path.join(bindir, "run.js"));
    writeFileSync(
      path.join(libdir, "cli.js"),
      'export const run = async () => { console.log("RUN_OK"); };',
    );

    const result = runNode([path.join(bindir, "run.js")], workdir);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("RUN_OK");
  });
});
