import { dump, load } from "js-yaml";
import type { Field, NetlifyCMSConfig } from "./types.js";
import { render } from "./render.js";
import { resolveRelations } from "./widget/relation.js";
import createNetlifyTypes from "./index.js";
import { describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { checkTypes, createWorkdir } from "./test/integration.js";
import { compileConfig, equivalentTypes } from "./test/config.js";

describe("Generated TypeScript", () => {
  it("compiles nested names that form type operators with an empty delimiter", () => {
    const workdir = createWorkdir();
    const operators = ["infer", "keyof", "readonly", "unique"];
    const collections = operators.map((word) => ({
      name: word[0],
      fields: [{ name: word.slice(1), widget: "object" as const, fields: [{ name: "title" }] }],
    }));

    const output = createNetlifyTypes({ collections }, { delimiter: "" });
    writeFileSync(path.join(workdir, "types.ts"), output);

    for (const word of operators) expect(output).toContain(`export interface _${word} {`);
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
            count: 42,
            quoted: "42",
            amount: "",
            choice: null,
            choices: null,
            rows: [null, ["yes"]],
            fixed: "yes",
            many: ["yes"],
            snippet: { source: "" },
            sample: { code: "" },
            raw: "",
            legacy: "",
            time: "",
            title: "",
            link: 0,
            other: "",
          };
          const edited: Entry = { ...saved, count: 0, quoted: 2, amount: 1.25 };
          const omitted: Pick<Entry, "choice" | "choices" | "metadata"> = {};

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
          const saved: Pick<Entry, "legacy" | "current"> = { legacy: [12, ""], current: [""] };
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

  it("keeps optional string relations distinct from unresolved targets", () => {
    const relation = { widget: "relation", collection: "Authors", required: false } as const;

    const output = compileConfig(
      {
        collections: [
          { name: "Authors", fields: [{ name: "slug", widget: "string" }] },
          {
            name: "Post",
            fields: [
              { ...relation, name: "author", value_field: "slug" },
              { ...relation, name: "missingField", value_field: "unknown" },
              {
                ...relation,
                name: "missingCollection",
                collection: "Unknown",
                value_field: "slug",
              },
            ],
          },
        ],
      },
      `
        const post: Post = {};
        post.author = "alice";
        post.author = "";

        // @ts-expect-error A string relation cannot contain a number.
        post.author = 11;

        // @ts-expect-error A cleared single relation uses an empty string.
        post.author = null;
      `,
    );

    expect(output).toContain("author?: string;");
    expect(output).toContain("missingField?: any;");
    expect(output).toContain("missingCollection?: any;");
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
              const saved: Pick<Entry, "image0" | "file1" | "image2Optional" | "file0Optional"> = {
                image0: ["one.jpg"],
                file1: ["one.pdf", "two.pdf"],
                image2Optional: "",
                file0Optional: "",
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
        const missing: TomlEntry = { quoted: 43, numeric: 44 };

        // @ts-expect-error Convert parser-specific dates to strings before use.
        yaml.published = new Date();
      `,
    );
  });
});
