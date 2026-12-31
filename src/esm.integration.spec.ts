import { dump, load } from "js-yaml";
import type { Field, NetlifyCMSConfig } from "./types.js";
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

  it("checks saved widget values for equivalent TypeScript and YAML inputs", () => {
    const workdir = createWorkdir();
    const config = {
      collections: [
        {
          name: "Entry",
          fields: [
            { name: "count", widget: "number", default: 42 },
            { name: "quoted", widget: "number", default: "42" },
            { name: "amount", widget: "number", required: false, value_type: "float" },
            { name: "choice", widget: "select", options: ["yes"], required: false },
            {
              name: "choices",
              widget: "select",
              options: ["yes"],
              multiple: true,
              required: false,
            },
            { name: "fixed", widget: "select", options: ["yes"] },
            { name: "many", widget: "select", options: ["yes"], multiple: true },
            {
              name: "rows",
              widget: "list",
              field: {
                name: "item",
                widget: "select",
                options: ["yes"],
                multiple: true,
                required: false,
              },
            },
            { name: "snippet", widget: "code", keys: { code: "source" } },
            { name: "sample", widget: "code", keys: { lang: "language" } },
            { name: "raw", widget: "code", output_code_only: true },
            { name: "metadata", widget: "hidden", default: { enabled: true } },
            { name: "legacy", widget: "date" },
            { name: "time", widget: "datetime" },
            { name: "title" },
            { name: "link", widget: "relation", collection: "Entry", value_field: "amount" },
            {
              name: "other",
              widget: "relation",
              collection: "Entry",
              value_field: "choice",
              required: false,
            },
          ],
        },
      ],
    } satisfies NetlifyCMSConfig;
    const output = equivalentTypes(workdir, config);
    expect(output).toContain('quoted: number | "42";');
    expect(output).toContain("metadata?: any;");
    expect(output).toContain("lang?: string;");
    expect(output).toContain("language?: string;");
    expect(output).toContain("rows?: (Entry_rows_item_options[] | null)[];");
    writeFileSync(
      path.join(workdir, "custom.yml"),
      "collections: [{name: Entry, fields: [{name: custom, widget: unknown}, {name: title}]}]",
    );
    expect(createNetlifyTypes(path.join(workdir, "custom.yml"))).toContain(
      "custom: any;\n  title: string;",
    );
    writeFileSync(
      path.join(workdir, "types.ts"),
      output +
        `
      const saved: Entry = {
        count:42, quoted:"42", amount:"", choice:null, choices:null, rows:[null,["yes"]],
        fixed:"yes", many:["yes"], snippet:{source:""}, sample:{code:""}, raw:"",
        legacy:"", time:"", title:"", link:0, other:""
      };
      const edited: Entry = {...saved, count:0, quoted:2, amount:1.25};
      const omitted: Pick<Entry,"choice"|"choices"|"metadata"> = {};
      // @ts-expect-error Numeric defaults do not admit strings.
      saved.count = "42";
      // @ts-expect-error Only the exact quoted default is valid.
      saved.quoted = "43";
      // @ts-expect-error Required single selections cannot be null.
      saved.fixed = null;
      // @ts-expect-error Required multiple selections cannot be null.
      saved.many = null;
      // @ts-expect-error Only the whole selection can be null.
      saved.rows = [[null]];
      // @ts-expect-error Required relations cannot be cleared.
      saved.link = "";
      // @ts-expect-error Cleared optional relations use the empty string.
      saved.other = null;
    `,
    );
    checkTypes(workdir);
  });

  it("uses the same relation targets for current, legacy and mixed keys in YAML and TypeScript", () => {
    const workdir = createWorkdir();
    const relation = { widget: "relation", collection: "Entry" } as const;
    const config = {
      collections: [
        {
          name: "Entry",
          fields: [
            { name: "id", widget: "number", required: false },
            { name: "title" },
            {
              ...relation,
              name: "legacy",
              valueField: "id",
              searchFields: ["title"],
              multiple: true,
            },
            {
              ...relation,
              name: "current",
              value_field: "id",
              search_fields: ["title"],
              multiple: true,
              required: false,
            },
            { ...relation, name: "mixed", valueField: "id", search_fields: ["title"] },
            { ...relation, name: "chain", value_field: "legacy.*", searchFields: ["title"] },
            {
              ...relation,
              name: "conflict",
              value_field: "id",
              valueField: "title",
              search_fields: ["id"],
              searchFields: ["title"],
            },
            { ...relation, name: "missing", valueField: "absent" },
            { ...relation, name: "parent", value_field: "*", required: false },
            { ...relation, name: "parentId", value_field: "parent.id" },
          ],
        },
      ],
    } satisfies NetlifyCMSConfig;
    const output = equivalentTypes(workdir, config);
    expect(output).toContain('legacy: (number | "")[];');
    expect(output).toContain('current?: (number | "")[];');
    for (const name of ["mixed", "chain", "conflict"]) expect(output).toContain(name + ": number;");
    expect(output).toContain("missing: any;");
    writeFileSync(
      path.join(workdir, "types.ts"),
      output +
        `
      const saved: Pick<Entry,"legacy"|"current"> = {legacy:[12,""],current:[""]};
      saved.legacy = [12];
      saved.current = [];
      // @ts-expect-error Numeric IDs cannot contain nonempty strings.
      saved.legacy = ["12"];
      // @ts-expect-error Optional relations still restrict the item type.
      saved.current = [null];
      // @ts-expect-error The current value key selects the numeric ID.
      const wrong: Entry["conflict"] = "title";
      // @ts-expect-error An optional parent still has a numeric ID.
      const wrongId: Entry["parentId"] = "12";
    `,
    );
    checkTypes(workdir);
  });

  it("requires a relation value key and reports a missing YAML key", () => {
    const workdir = createWorkdir();
    const config = {
      collections: [
        {
          name: "Entry",
          fields: [
            // @ts-expect-error A search key cannot replace the value key.
            { name: "link", widget: "relation", collection: "Entry", searchFields: ["title"] },
          ],
        },
      ],
    } satisfies NetlifyCMSConfig;
    const file = path.join(workdir, "config.yml");
    writeFileSync(file, dump(config));
    expect(() => createNetlifyTypes(file)).toThrow(
      'Invalid relation reference "Entry/undefined". Expected collection/field.',
    );
  });

  it("checks saved Cloudinary image and file values for the Choose control", () => {
    const workdir = createWorkdir();
    const cases = [
      // Global multiple, field multiple, saved as an array.
      [false, undefined, false],
      [false, false, false],
      [false, true, true],
      [undefined, true, true],
      [true, undefined, true],
      [true, true, true],
      [true, false, true],
    ] as const;
    for (const [global, local, array] of cases) {
      const fields = (["image", "file"] as const).flatMap((widget) =>
        [undefined, false, true].flatMap((allow_multiple, index) =>
          [true, false].map((required) => ({
            name: widget + index + (required ? "" : "Optional"),
            widget,
            required,
            allow_multiple,
            media_library: local === undefined ? undefined : { config: { multiple: local } },
          })),
        ),
      );
      const config = {
        media_library: { name: "cloudinary", config: { multiple: global } },
        collections: [{ name: "Entry", fields }],
      };
      const output = equivalentTypes(workdir, config);
      for (const { name, required } of fields) {
        const type = !array ? "string" : required ? "string[]" : 'string[] | ""';
        expect(output).toContain(`${name}${required ? "" : "?"}: ${type};`);
      }
      if (global === false && local === true) {
        writeFileSync(
          path.join(workdir, "types.ts"),
          output +
            `
          const saved: Pick<Entry,"image0"|"file1"|"image2Optional"|"file0Optional"> = {
            image0:["one.jpg"],file1:["one.pdf","two.pdf"],image2Optional:"",file0Optional:""
          };
          saved.file0Optional = ["one.pdf"];
          // @ts-expect-error Even one selected image is saved in an array.
          saved.image0 = "one.jpg";
          // @ts-expect-error Only the empty string can replace an optional array.
          saved.file0Optional = "one.pdf";
          // @ts-expect-error A required field cannot be cleared.
          saved.file1 = "";
        `,
        );
      }
    }
    checkTypes(workdir);
  });

  function equivalentTypes(workdir: string, config: NetlifyCMSConfig) {
    const file = path.join(workdir, "config.yml");
    writeFileSync(file, dump(config));
    const output = createNetlifyTypes(config);
    expect(createNetlifyTypes(file)).toBe(output);
    return output;
  }

  function compileConfig(config: NetlifyCMSConfig, assignments: string) {
    const workdir = createWorkdir();
    const output = equivalentTypes(workdir, config);
    writeFileSync(path.join(workdir, "types.ts"), output + assignments);
    checkTypes(workdir);
    return output;
  }

  const localizedFields = [
    { name: "title", i18n: true },
    { name: "subtitle", i18n: true },
    { name: "id", widget: "number", i18n: "duplicate" },
    { name: "internal", i18n: "none" },
    { name: "body", widget: "markdown", i18n: true },
  ] satisfies Field[];

  it.each(["multiple_files", "multiple_folders"] as const)(
    "exports distinct entries for %s",
    (structure) => {
      const output = compileConfig(
        {
          i18n: { structure, locales: ["en", "de"] },
          collections: [{ name: "Post", i18n: true, fields: localizedFields }],
        },
        `
      const original: Post_default = {title:"Hello",subtitle:"World",id:11,internal:"draft"};
      const missing: Post_translation = {};
      const partial: Post_translation = {title:"Hallo"};
      const file: Post = Math.random() ? original : partial;
      // @ts-expect-error The default entry needs the other fields.
      const incomplete: Post_default = {title:"Hello"};
      // @ts-expect-error This value belongs only to the default entry.
      const invalid: Post_translation = {internal:"draft"};
    `,
      );
      expect(output).toContain("export type Post = Post_default | Post_translation;");
      expect(output).not.toContain("body");
    },
  );

  it("requires each single-file locale and applies collection settings before file settings", () => {
    const fields = localizedFields.slice(0, 4);
    const override = {
      structure: "single_file" as const,
      locales: ["es", "fr"],
      default_locale: "fr",
    };
    const output = compileConfig(
      {
        i18n: { structure: "single_file", locales: ["de", "en", "pt-BR"], default_locale: "en" },
        collections: [
          { name: "Post", i18n: true, fields },
          { name: "Folder", i18n: override, fields },
          {
            name: "Pages",
            i18n: override,
            files: [
              { name: "About", i18n: { locales: ["it", "fi"], default_locale: "es" }, fields },
              { name: "Home", i18n: true, fields },
              { name: "Contact", i18n: false, fields },
              { name: "Info", fields },
            ],
          },
          { name: "Flat", i18n: false, files: [{ name: "Plain", i18n: true, fields }] },
        ],
      },
      `
      const original = {title:"Hello",subtitle:"World",id:11,internal:"draft"};
      const post: Post = {en:original,de:{},"pt-BR":{title:"Olá"}};
      // @ts-expect-error The de key is required even for an empty translation.
      const missing: Post = {en:original,"pt-BR":{}};
      // @ts-expect-error Default fields are required even when en is not first.
      const incomplete: Post = {en:{},de:{},"pt-BR":{}};
      const about: About = {fr:original,es:{title:"Hola",id:11}};
      const folder: Folder = about;
      const home: Home = about;
      const contact: Contact = {fr:original,es:{title:"Hola"}};
      const plain: Plain = original;
      // @ts-expect-error The file does not enable duplicate fields.
      contact.es.id = 11;
      // @ts-expect-error An omitted file setting also disables duplicate fields.
      const info: Info = {fr:original,es:{id:11}};
    `,
    );
    expect(output).toContain('"pt-BR": Post_translation;');
    expect(output).toContain("fr: About_default;");
    expect(output).toContain("es: About_translation;");
  });
  it("keeps localized Markdown bodies and distinguishes translated objects from new list rows", () => {
    const fields = [
      { name: "translated", i18n: true },
      { name: "copied", widget: "number", i18n: "duplicate" },
      { name: "local", widget: "number", i18n: "none" },
    ] satisfies Field[];
    const output = compileConfig(
      {
        i18n: { locales: ["en", "de"], structure: "single_file" },
        collections: [
          {
            name: "Story",
            i18n: true,
            fields: [
              { name: "body", widget: "markdown", i18n: true },
              { name: "details", widget: "object", i18n: true, fields },
              { name: "rows", widget: "list", i18n: true, fields },
              { name: "snippet", widget: "code", i18n: true },
            ],
          },
          {
            name: "Pages",
            i18n: true,
            files: [
              {
                name: "Page",
                file: "page.md",
                i18n: true,
                fields: [{ name: "body", widget: "text", i18n: true }],
              },
            ],
          },
        ],
      },
      `
      const original={translated:"Hello",copied:11,local:12};
      const story: Story = {
        en:{body:"Hello",details:original,rows:[original],snippet:{code:"hello"}},
        de:{body:"Hallo",details:{translated:"Hallo",copied:11},
          rows:[{translated:"Zeile",copied:21,local:22},{translated:"Zwei"}],snippet:{code:"hallo"}}
      };
      const page: Page = {en:{body:"Hello"},de:{body:"Hallo"}};
      // @ts-expect-error The translated object excludes the field marked none.
      story.de.details = {translated:"Hallo",local:22};
      // @ts-expect-error The default body is required inside the locale.
      const bad: Page = {en:{},de:{}};
      // @ts-expect-error Code properties retain their widget requirements.
      story.de.snippet = {};
    `,
    );
    expect(output).toContain("body?: string;");
  });
  it.each(["multiple_files", "multiple_folders", "single_file"] as const)(
    "resolves relations to %s entry interfaces",
    (structure) => {
      const author = { widget: "relation", collection: "Authors", i18n: true } as const;
      const fields = [
        { ...author, name: "id", value_field: "id" },
        { ...author, name: "record", value_field: "*" },
      ];
      const output = compileConfig(
        {
          i18n: { structure, locales: ["en", "pt-BR"] },
          collections: [
            { name: "Plain", fields },
            { name: "Posts", i18n: true, fields },
            { name: "Authors", i18n: true, fields: [{ name: "id", widget: "number", i18n: true }] },
          ],
        },
        `
      const plain: Plain = {id:11,record:{id:11}};
      const original: Posts_default = plain;
      const translation: Posts_translation = {id:21,record:{id:21}};
      // @ts-expect-error The public root must not cause a fallback to any.
      plain.id = "11";
      // @ts-expect-error Translations still use numeric IDs.
      translation.id = "21";
    `,
      );
      expect(output).toContain("record: Authors_default;");
      expect(output).toContain("record?: Authors_translation;");
    },
  );
  it("accepts only empty objects for translations with no available fields", () => {
    const fields: Field[] = [{ name: "id", widget: "number", i18n: "none" }];
    const output = compileConfig(
      {
        i18n: { locales: ["en", "de"], structure: "single_file" },
        collections: [
          { name: "Post", i18n: true, fields },
          {
            name: "Nested",
            i18n: true,
            fields: [{ name: "details", widget: "object", i18n: true, fields }],
          },
          { name: "Unchanged", fields: [] },
        ],
      },
      `
      const saved: Post = {en:{id:11},de:{}};
      // @ts-expect-error A locale requires an object.
      saved.de = 42;
      // @ts-expect-error The ID exists only in the default locale.
      saved.de = {id:11};
      const nested: Nested_translation = {details:{}};
      // @ts-expect-error Nested objects also exclude fields marked none.
      nested.details = {id:11};
    `,
    );
    expect(output).toContain("export interface Unchanged {}");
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
    const compiler = runNode(
      [
        fileURLToPath(import.meta.resolve("typescript/bin/tsc")),
        "--strict",
        "--module",
        "NodeNext",
        "--target",
        "ES2022",
        "example.mts",
      ],
      workdir,
    );
    expect(compiler.status, compiler.stdout + compiler.stderr).toBe(0);
    const result = runNode(["example.mjs"], workdir);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.trim()).toBe("/* eslint-disable */\n" + expected.trim());
  });

  it("checks saved data and front matter against the generated file types", () => {
    const fields: Field[] = [
      { name: "amount", widget: "number", required: false },
      { name: "choice", widget: "select", required: false, options: ["yes"] },
      { name: "quoted", widget: "number", default: "42" },
      { name: "numeric", widget: "number", default: 42 },
      { name: "body", widget: "text" },
      { name: "published", widget: "datetime", required: false },
    ];
    const json = JSON.parse('{"amount":"","choice":null,"quoted":"42","numeric":42,"body":"Text"}');
    const yaml = load(
      'amount: ""\nchoice: null\nquoted: 43\nnumeric: 44\nbody: Text\npublished: 2025-02-03T10:15:00Z',
    );
    const markdown =
      '---\namount: ""\nchoice: null\nquoted: 43\nnumeric: 44\ndetails: {body: Nested}\npublished: 2025-02-03T10:15:00Z\n---\nText';
    const frontMatter = load(markdown.split("---")[1]);
    for (const data of [yaml, frontMatter])
      expect(data).toMatchObject({ published: "2025-02-03T10:15:00Z" });
    // Saved TOML data after parsing. The editor omitted the cleared select.
    const toml = { amount: "", quoted: "42", numeric: 42, body: "Text" };
    compileConfig(
      {
        collections: [
          { name: "JsonEntry", format: "json", fields },
          { name: "YamlEntry", format: "yaml", fields },
          { name: "TomlEntry", format: "toml", fields },
          {
            name: "MarkdownEntry",
            format: "yaml-frontmatter",
            fields: [
              ...fields,
              { name: "details", widget: "object", fields: [{ name: "body", widget: "text" }] },
            ],
          },
        ],
      },
      `
      const json: JsonEntry = ${JSON.stringify(json)};
      const yaml: YamlEntry = ${JSON.stringify(yaml)};
      const toml: TomlEntry = ${JSON.stringify(toml)};
      const metadata: MarkdownEntry = ${JSON.stringify(frontMatter)};
      const nestedBody: string = metadata.details.body;
      // @ts-expect-error The Markdown body follows the front matter.
      metadata.body = "Text";
      // @ts-expect-error The data file requires its body.
      const missing: TomlEntry = {quoted:43,numeric:44};
      // @ts-expect-error Convert parser-specific dates to strings before use.
      yaml.published = new Date();
    `,
    );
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
