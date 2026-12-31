import { describe, expect, it } from "vitest";
import type { Field } from "./types.js";
import { loadConfig } from "./input.js";
import { generateTypes } from "./generate.js";

describe("Type generation", () => {
  it("resolves punctuation in field names without interpreting select values as relations", () => {
    const types = generateTypes({
      collections: [
        {
          name: "posts",
          widget: "root",
          fields: [
            { name: "id; key", widget: "number" },
            { name: "related", widget: "relation", collection: "posts", value_field: "id; key" },
            { name: "choices", widget: "select", options: ["~posts/id", "a; b", "{ x }"] },
          ],
        },
      ],
    });

    expect(types).toContain('"id; key": number;');
    expect(types).toContain("related: number;");
    expect(types).toContain('export type posts_choices_options = "~posts/id" | "a; b" | "{ x }";');
  });

  it("preserves array dimensions when one relation refers to another", () => {
    const types = generateTypes({
      collections: [
        {
          name: "posts",
          widget: "root",
          fields: [
            { name: "title", widget: "string" },
            {
              name: "titles",
              widget: "relation",
              collection: "posts",
              value_field: "title",
              multiple: true,
            },
            {
              name: "groups",
              widget: "relation",
              collection: "posts",
              value_field: "titles",
              multiple: true,
            },
          ],
        },
      ],
    });

    expect(types).toContain("titles: string[];");
    expect(types).toContain("groups: string[][];");
  });

  it("rejects duplicate type names after field name formatting", () => {
    const fields = ["a-b", "a_b"].map((name) => ({
      name,
      widget: "object" as const,
      fields: [{ name: "title", widget: "string" as const }],
    }));

    expect(() =>
      generateTypes({ collections: [{ name: "posts", widget: "root", fields }] }),
    ).toThrow('Duplicate generated type name "posts_a_b"');
  });

  it("rejects duplicate type names shared by an interface and a select alias", () => {
    expect(() =>
      generateTypes({
        collections: [
          {
            name: "posts",
            widget: "root",
            fields: [
              { name: "status", widget: "select", options: ["active"] },
              {
                name: "status_options",
                widget: "object",
                fields: [{ name: "title", widget: "string" }],
              },
            ],
          },
        ],
      }),
    ).toThrow('Duplicate generated type name "posts_status_options"');
  });

  it("generates an empty interface for a collection with no fields", () => {
    const types = generateTypes({
      collections: [{ name: "posts", widget: "root", fields: [] }],
    });

    expect(types).toContain("export interface posts {}");
  });

  it("keeps the string array fallback for an empty list field", () => {
    const types = generateTypes({
      collections: [
        {
          name: "posts",
          widget: "root",
          fields: [{ name: "tags", widget: "list", fields: [] }],
        },
      ],
    });

    expect(types).toContain("tags: string[];");
  });

  it("generates interfaces for empty objects and lists of empty objects", () => {
    const details: Field = { name: "details", widget: "object", fields: [] };

    const types = generateTypes({
      collections: [
        {
          name: "posts",
          widget: "root",
          fields: [
            { ...details, required: false },
            { name: "items", widget: "list", field: details },
          ],
        },
      ],
    });

    expect(types).toContain("export interface posts_details {}");
    expect(types).toContain("details?: posts_details;");
    expect(types).toContain("export interface posts_items_details {}");
    expect(types).toContain("items: posts_items_details[];");
  });

  it("keeps optional primitive lists optional without changing the item type", () => {
    const types = generateTypes({
      collections: [
        {
          name: "posts",
          widget: "root",
          fields: [
            {
              name: "flags",
              widget: "list",
              field: { name: "flag", widget: "boolean", required: false },
            },
          ],
        },
      ],
    });

    expect(types).toContain("flags?: boolean[];");
  });

  it("preserves punctuation in a relation field path", () => {
    const types = generateTypes({
      collections: [
        {
          name: "posts",
          widget: "root",
          fields: [
            { name: "ready?", widget: "boolean" },
            { name: "related", widget: "relation", collection: "posts", value_field: "ready?" },
          ],
        },
      ],
    });

    expect(types).toContain("related: boolean;");
  });

  it("generates a discriminator for a typed list variant with no other fields", () => {
    const types = generateTypes({
      collections: [
        {
          name: "posts",
          widget: "root",
          fields: [
            {
              name: "blocks",
              widget: "list",
              types: [{ name: "divider", widget: "object", fields: [] }],
            },
          ],
        },
      ],
    });

    expect(types).toContain('export interface posts_blocks_divider {\n  type: "divider";\n}');
  });

  it.each([undefined, "kind"])("rejects a field that duplicates typeKey %s", (typeKey) => {
    const name = typeKey ?? "type";
    const blocks: Field = {
      name: "blocks",
      widget: "list",
      typeKey,
      types: [{ name: "hero", widget: "object", fields: [{ name, widget: "string" }] }],
    };

    expect(() =>
      generateTypes({ collections: [{ name: "posts", widget: "root", fields: [blocks] }] }),
    ).toThrow(`Field "blocks.hero.${name}" conflicts with the list type key`);
  });

  it.each(["class", "interface", "string", "default"])("prefixes reserved name %s", (name) => {
    const types = generateTypes({
      collections: [
        {
          name,
          widget: "root",
          fields: [
            { name: "class", widget: "string" },
            { name: "related", widget: "relation", collection: name, value_field: "*" },
          ],
        },
      ],
    });

    expect(types).toContain(`export interface _${name} {`);
    expect(types).toContain("class: string;");
    expect(types).toContain(`related: _${name};`);
  });

  it.each([3, 4])("preserves %i levels of single-field lists", (depth) => {
    let field: Field = { name: "value", widget: "string" };
    for (let i = 0; i < depth; i++) {
      field = { name: "items", widget: "list", field };
    }
    const types = generateTypes({
      collections: [{ name: "posts", widget: "root", fields: [field] }],
    });

    expect(types).toContain(`items: string${"[]".repeat(depth)};`);
  });

  it.each([false, true])(
    "prefixes numeric collection names and references (label: %s)",
    (label) => {
      const types = generateTypes(
        {
          collections: [
            {
              name: "2026news",
              label: "2026news",
              widget: "root",
              fields: [
                { name: "id", widget: "number" },
                { name: "related", widget: "relation", collection: "2026news", value_field: "*" },
                { name: "info", widget: "object", fields: [{ name: "title", widget: "string" }] },
              ],
            },
          ],
        },
        { label, delimiter: "" },
      );

      expect(types).toContain("export interface _2026news {");
      expect(types).toContain("related: _2026news;");
      expect(types).toContain("info: _2026newsinfo;");
    },
  );

  it.each([
    [{ label: true }, "Writer", "Writer_ContactInfo"],
    [{ capitalize: true }, "Authors", "Authors_Profile"],
    [{ label: true, capitalize: true, delimiter: "" }, "Writer", "WriterContactInfo"],
  ] as const)("resolves relations with naming options %j", (options, author, profile) => {
    const relation = (name: string, value_field: string) => ({
      name,
      widget: "relation" as const,
      collection: "authors",
      value_field,
    });

    const types = generateTypes(
      {
        collections: [
          {
            name: "posts",
            widget: "root",
            fields: [
              relation("author", "id"),
              relation("record", "*"),
              relation("authorVerified", "profile.verified"),
              relation("details", "profile.*"),
            ],
          },
          {
            name: "authors",
            label_singular: "Writer",
            widget: "root",
            fields: [
              { name: "id", widget: "number" },
              {
                name: "profile",
                label: "Contact Info",
                widget: "object",
                fields: [{ name: "verified", widget: "boolean" }],
              },
            ],
          },
        ],
      },
      options,
    );

    expect(types).toContain("author: number;");
    expect(types).toContain(`record: ${author};`);
    expect(types).toContain("authorVerified: boolean;");
    expect(types).toContain(`details: ${profile};`);
  });

  it("escapes quotes, backslashes and line breaks in select options", () => {
    const types = generateTypes({
      collections: [
        {
          name: "posts",
          widget: "root",
          fields: [
            {
              name: "caption",
              widget: "select",
              options: ['Say "hello"', "a\\b", "two\nlines"],
            },
          ],
        },
      ],
    });

    expect(types).toContain(
      'export type posts_caption_options = "Say \\"hello\\"" | "a\\\\b" | "two\\nlines";',
    );
  });

  it("preserves hyphenated field names and resolves relations to them", () => {
    const types = generateTypes({
      collections: [
        {
          name: "posts",
          widget: "root",
          fields: [
            { name: "post-id", widget: "number", required: false },
            { name: "post-title", widget: "string" },
            {
              name: "related-post",
              widget: "relation",
              collection: "posts",
              value_field: "post-id",
            },
            {
              name: "post-info",
              widget: "object",
              fields: [{ name: "is-new", widget: "boolean" }],
            },
          ],
        },
      ],
    });

    expect(types).toContain('"post-id"?: number | "";');
    expect(types).toContain('"post-title": string;');
    expect(types).toContain('"related-post": number;');
    expect(types).toContain('"post-info": posts_post_info;');
    expect(types).toContain('"is-new": boolean;');
  });

  it.each(["-", ".", " "])("rejects invalid type name delimiter %j", (delimiter) => {
    expect(() => generateTypes({ collections: [] }, { delimiter })).toThrow("Invalid delimiter");
  });

  it("should support a unicode delimiter for type names", () => {
    const types = generateTypes(
      {
        collections: [
          {
            name: "posts",
            widget: "root",
            fields: [
              {
                name: "author",
                widget: "object",
                fields: [{ name: "name", widget: "string" }],
              },
            ],
          },
        ],
      },
      { delimiter: "é" },
    );

    expect(types).toContain("export interface postséauthor {");
    expect(types).toContain("author: postséauthor;");
  });

  it("keeps the leading underscore of a nested field after the default delimiter", () => {
    const types = generateTypes({
      collections: [{ name: "posts", fields: [{ name: "_meta", widget: "object", fields: [] }] }],
    });

    expect(types).toContain("export interface posts__meta {");
    expect(types).toContain("_meta: posts__meta;");
  });

  it("keeps the reserved collection prefix on nested types with an empty delimiter", () => {
    const types = generateTypes(
      {
        collections: [
          { name: "class", fields: [{ name: "author", widget: "object", fields: [] }] },
        ],
      },
      { delimiter: "" },
    );

    expect(types).toContain("export interface _classauthor {");
    expect(types).toContain("author: _classauthor;");
  });
});

describe("Kitchen sink configuration", () => {
  it.each([
    ["default names", { label: false }],
    ["labels", { label: true }],
    ["capitalized names", { capitalize: true }],
    ["custom delimiter", { delimiter: "__" }],
    ["capitalized labels without a delimiter", { label: true, capitalize: true, delimiter: "" }],
  ])("generates types with %s", (_, options) => {
    expect(generateTypes(loadConfig("kitchen-sink.yml"), options)).toMatchSnapshot();
  });
});

describe("Document body", () => {
  const fields: Field[] = [{ name: "body", widget: "richtext" }];

  it.each([undefined, "frontmatter", "yaml-frontmatter", "toml-frontmatter", "json-frontmatter"])(
    "separates the root body for %s",
    (format) => {
      const types = generateTypes({
        collections: [
          {
            name: "posts",
            format,
            fields: [
              ...fields,
              { name: "sections", widget: "list", fields },
              { name: "info", widget: "object", fields },
            ],
          },
        ],
      });

      expect(types).toContain(
        "interface posts {\n  sections: posts_sections[];\n  info: posts_info;\n}",
      );

      for (const name of ["posts_sections", "posts_info"])
        expect(types).toContain(`interface ${name} {\n  body: string;`);
    },
  );
});

describe("File collection relations", () => {
  const relation = (
    name: string,
    collection: string,
    file: string,
    value_field: string,
  ): Extract<Field, { widget: "relation" }> => ({
    name,
    widget: "relation",
    collection,
    file,
    value_field,
  });

  it("resolves list items with custom names and preserves multiple selection", () => {
    const types = generateTypes(
      {
        collections: [
          {
            name: "posts",
            fields: [{ ...relation("ids", "settings", "general", "authors.*.id"), multiple: true }],
          },
          {
            name: "settings",
            files: [
              {
                name: "general",
                label: "Site Info",
                file: "general.yml",
                fields: [
                  { name: "authors", widget: "list", fields: [{ name: "id", widget: "number" }] },
                ],
              },
            ],
          },
        ],
      },
      { label: true, capitalize: true, delimiter: "__" },
    );

    expect(types).toContain("interface SiteInfo__Authors");
    expect(types).toContain("ids: number[];");
  });

  it("distinguishes equal file names and does not guess missing targets", () => {
    const types = generateTypes({
      collections: [
        { name: "first", files: [{ name: "general", fields: [{ name: "id", widget: "number" }] }] },
        {
          name: "second",
          files: [{ name: "general", fields: [{ name: "id", widget: "boolean" }] }],
        },
        {
          name: "posts",
          fields: [
            relation("a", "first", "general", "id"),
            relation("b", "second", "general", "id"),
            relation("c", "missing", "general", "id"),
          ],
        },
      ],
    });

    expect(types).toContain("interface first_general");
    expect(types).toContain("interface second_general");
    expect(types).toContain("a: number;\n  b: boolean;\n  c: any;");
  });

  it("keeps folder and file references separate when labels differ", () => {
    const types = generateTypes(
      {
        collections: [
          { name: "authors", label: "People", fields: [{ name: "id", widget: "number" }] },
          {
            name: "settings",
            files: [
              { name: "authors", label: "Directory", fields: [{ name: "id", widget: "uuid" }] },
            ],
          },
          {
            name: "posts",
            fields: [
              { name: "author", widget: "relation", collection: "authors", value_field: "id" },
              relation("editor", "settings", "authors", "id"),
            ],
          },
        ],
      },
      { label: true },
    );

    expect(types).toContain("author: number;\n  editor: string;");
  });

  it("follows the same field name through two files and detects a cycle", () => {
    const last: Field[] = [{ name: "id", widget: "uuid" }];
    const config = {
      collections: [
        { name: "posts", fields: [relation("author", "settings", "first", "id")] },
        {
          name: "settings",
          files: [
            { name: "first", fields: [relation("id", "settings", "second", "id")] },
            { name: "second", fields: last },
          ],
        },
      ],
    };

    expect(generateTypes(config)).toContain("author: string;");

    last[0] = relation("id", "settings", "first", "id");

    expect(() => generateTypes(config)).toThrow(
      "settings/first/id -> settings/second/id -> settings/first/id",
    );
  });
});

it("rejects duplicate properties in a nested interface", () => {
  const fields: Field[] = [
    { name: "details", widget: "object", fields: [{ name: "title" }, { name: "title" }] },
  ];

  expect(() => generateTypes({ collections: [{ name: "posts", fields }] })).toThrow(
    'Duplicate field "title" in "posts_details"',
  );
});

it("continues a field path through a relation to a list", () => {
  const fields: Field[] = [
    { name: "authors", widget: "list", fields: [{ name: "id", widget: "number" }] },
    { name: "links", widget: "relation", collection: "posts", value_field: "authors" },
    { name: "authorId", widget: "relation", collection: "posts", value_field: "links.*.id" },
    { name: "author", widget: "relation", collection: "posts", value_field: "links.*" },
  ];

  const types = generateTypes({ collections: [{ name: "posts", fields }] });

  expect(types).toContain("authorId: number;");
  expect(types).toContain("author: posts_authors;");
});

it("does not use a generated label as a collection name", () => {
  const fields: Field[] = [
    { name: "id", widget: "number" },
    { name: "link", widget: "relation", collection: "Articles", value_field: "id" },
  ];

  expect(
    generateTypes({ collections: [{ name: "posts", label: "Articles", fields }] }, { label: true }),
  ).toContain("link: any;");
});

it.each([Infinity, -Infinity, NaN])("rejects non-finite select values (%s)", (value) => {
  for (const option of [value, { label: "invalid", value }]) {
    const fields: Field[] = [{ name: "status", widget: "select", options: [option] }];

    expect(() => generateTypes({ collections: [{ name: "posts", fields }] })).toThrow(
      'Select field "status"',
    );
  }
});

it.each([false, true])(
  "keeps single relation values separate from cached targets (optional first: %s)",
  (optionalFirst) => {
    const callers = [optionalFirst, !optionalFirst].flatMap((optional) =>
      ["id", "choice", "choices.*"].map((value_field, index) => ({
        name: (optional ? "optional" : "required") + index,
        widget: "relation" as const,
        collection: "Entry",
        value_field,
        required: !optional,
      })),
    );

    const output = generateTypes({
      collections: [
        {
          name: "Entry",
          fields: [
            { name: "id", widget: "number", required: false },
            { name: "choice", widget: "select", options: ["a"], required: false },
            { name: "choices", widget: "select", options: ["a"], multiple: true, required: false },
            ...callers,
          ],
        },
      ],
    });
    ["number", "Entry_choice_options", "Entry_choices_options"].forEach((type, index) => {
      expect(output).toContain(`required${index}: ${type};`);
      expect(output).toContain(`optional${index}?: ${type} | "";`);
    });
  },
);

it.each([true, false])("follows an optional object relation (object first: %s)", (objectFirst) => {
  const author: Field = {
    name: "author",
    widget: "relation",
    collection: "people",
    value_field: "*",
    required: false,
  };
  const id: Field = {
    name: "authorId",
    widget: "relation",
    collection: "posts",
    value_field: "author.id",
  };

  const output = generateTypes({
    collections: [
      { name: "posts", fields: objectFirst ? [author, id] : [id, author] },
      { name: "people", fields: [{ name: "id", widget: "number" }] },
    ],
  });

  expect(output).toContain('author?: people | "";');
  expect(output).toContain("authorId: number;");
});
