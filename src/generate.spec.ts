import { describe, expect, it } from "vitest";
import type { Field } from "./types.js";
import { loadConfig } from "./input.js";
import { generateTypes, hasExternalMediaLibrary } from "./generate.js";

describe("Output testing", () => {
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
    expect(types).toContain('"post-id"?: number;');
    expect(types).toContain('"post-title": string;');
    expect(types).toContain('"related-post": number;');
    expect(types).toContain('"post-info": posts_post_info;');
    expect(types).toContain('"is-new": boolean;');
  });

  it("should parse kitchen sink correctly", () => {
    const config = loadConfig("kitchen-sink.yml");

    expect(generateTypes(config, { label: false })).toMatchSnapshot();
  });

  it("should parse kitchen sink with label option", () => {
    const config = loadConfig("kitchen-sink.yml");

    expect(generateTypes(config, { label: true })).toMatchSnapshot();
  });

  it("should support capitalization of type names", () => {
    const config = loadConfig("kitchen-sink.yml");

    expect(generateTypes(config, { capitalize: true })).toMatchSnapshot();
  });

  it.each(["-", ".", " "])("rejects invalid type name delimiter %j", (delimiter) => {
    expect(() => generateTypes({ collections: [] }, { delimiter })).toThrow("Invalid delimiter");
  });

  it("should support custom delimiter for type names", () => {
    const config = loadConfig("kitchen-sink.yml");

    expect(generateTypes(config, { delimiter: "__" })).toMatchSnapshot();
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

  it("should support label, capitalization and delimiter at the same time", () => {
    const config = loadConfig("kitchen-sink.yml");

    expect(
      generateTypes(config, { label: true, capitalize: true, delimiter: "" }),
    ).toMatchSnapshot();
  });
});

describe("hasExternalMediaLibrary()", () => {
  it("should return false if no media_library defined", () => {
    expect(hasExternalMediaLibrary({ collections: [] })).toBe(false);
  });

  it("should return true if media_library defined", () => {
    expect(
      hasExternalMediaLibrary({ collections: [], media_library: { name: "test", config: {} } }),
    ).toBe(true);
  });
});
