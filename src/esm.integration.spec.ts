import { render } from "./render.js";
import { resolveRelations } from "./widget/relation.js";
import createNetlifyTypes from "./index.js";
import { beforeAll, describe, expect, it, onTestFinished } from "vitest";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  linkSync,
  symlinkSync,
  copyFileSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  readFileSync,
  existsSync,
  lstatSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const srcDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(srcDir, "..");
const runScript = path.resolve(projectRoot, "bin/run.js");

const runNode = (args: string[], cwd: string) =>
  spawnSync(process.execPath, args, {
    cwd,
    encoding: "utf8",
  });

describe("ESM integration", () => {
  beforeAll(() => {
    const result = spawnSync("npm", ["run", "build"], {
      cwd: projectRoot,
      encoding: "utf8",
    });

    if (result.status !== 0) {
      throw new Error(`Build failed:\n${result.stderr || result.stdout}`);
    }
  });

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

  const configPath = path.join(projectRoot, "kitchen-sink.yml");

  const createWorkdir = () => {
    const dir = mkdtempSync(path.join(tmpdir(), "netlify-ts-cli-"));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    return dir;
  };

  it("uses the default output path and passes naming options to the generator", () => {
    const workdir = createWorkdir();
    const result = runNode([runScript, configPath, "--capitalize", "--delimiter=__"], workdir);

    expect(result.status, result.stderr).toBe(0);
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

  it("preserves union and array boundaries through relation resolution", () => {
    const workdir = createWorkdir();
    const text = { kind: "primitive", name: "string" } as const;
    const output = render(
      resolveRelations([
        { kind: "alias", name: "Option", type: { kind: "literal", value: "yes" } },
        {
          kind: "interface",
          name: "Entry",
          properties: [
            {
              name: "id",
              required: false,
              type: {
                kind: "union",
                members: [
                  { kind: "primitive", name: "number" },
                  { kind: "literal", value: "" },
                ],
              },
            },
            {
              name: "choices",
              required: true,
              type: {
                kind: "union",
                members: [
                  { kind: "array", item: { kind: "reference", name: "Option" } },
                  { kind: "primitive", name: "null" },
                ],
              },
            },
            {
              name: "media",
              required: true,
              type: { kind: "union", members: [text, { kind: "array", item: text }] },
            },
          ],
        },
        {
          kind: "alias",
          name: "Ids",
          type: { kind: "array", item: { kind: "relation", collection: "Entry", field: "id" } },
        },
        {
          kind: "alias",
          name: "Rows",
          type: {
            kind: "array",
            item: { kind: "relation", collection: "Entry", field: "choices" },
          },
        },
      ]),
    );
    expect(output).toContain('id?: number | "";');
    expect(output).toContain("choices: Option[] | null;");
    expect(output).toContain("media: string | string[];");
    expect(output).toContain('type Ids = (number | "")[];');
    expect(output).toContain("type Rows = (Option[] | null)[];");
    writeFileSync(
      path.join(workdir, "types.ts"),
      output +
        `
      const entry: Entry = { choices: null, media: ["image"] };
      const ids: Ids = [0, ""];
      const rows: Rows = [null, ["yes"]];
      // @ts-expect-error Only the empty string is valid.
      const badIds: Ids = ["0"];
      // @ts-expect-error Null applies to the selection, not its items.
      const badRows: Rows = [[null]];
    `,
    );
    checkTypes(workdir);
  });

  function checkTypes(workdir: string) {
    const compiler = runNode(
      [
        fileURLToPath(import.meta.resolve("typescript/bin/tsc")),
        "--noEmit",
        "--strict",
        "--skipLibCheck",
        "types.ts",
      ],
      workdir,
    );
    expect(compiler.status, compiler.stdout + compiler.stderr).toBe(0);
  }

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

  it("replaces an output symlink instead of overwriting its target", () => {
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
    const workdir = mkdtempSync(path.join(tmpdir(), "netlify-ts-bin-missing-"));
    const bindir = path.join(workdir, "bin");

    mkdirSync(bindir, { recursive: true });
    copyFileSync(runScript, path.join(bindir, "run.js"));

    const result = runNode([path.join(bindir, "run.js")], workdir);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Build output not found.");

    rmSync(workdir, { recursive: true, force: true });
  });

  it("loads and executes lib/cli.js from the bin entrypoint", () => {
    const workdir = mkdtempSync(path.join(tmpdir(), "netlify-ts-bin-wire-"));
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

    rmSync(workdir, { recursive: true, force: true });
  });
});
