import { describe, expect, it } from "vitest";
import { normalizeCollection } from "./collection.js";

describe("Collection normalization", () => {
  it("reports the collection name if both fields and files are missing", () => {
    expect(() => normalizeCollection({ name: "posts" })).toThrow(
      'Collection "posts" must have a fields or files array',
    );
  });

  it("reports a missing fields array in a file collection", () => {
    expect(() => normalizeCollection({ name: "pages", files: [{ name: "about" }] })).toThrow(
      'File "about" in collection "pages" must have a fields array',
    );
  });

  it.each([undefined, 42])("rejects a file collection with name %j", (name) => {
    expect(() => normalizeCollection({ name, files: [{ name: "about", fields: [] }] })).toThrow(
      "Collection must have a name string.",
    );
  });

  it.each([null, "title", [], {}, { name: 42 }])("reports an invalid field %j", (field) => {
    expect(() => normalizeCollection({ name: "posts", fields: [field] })).toThrow(
      'Collection "posts".fields[0] must be an object with a name string.',
    );
  });

  it("reports the file and path of an invalid nested field", () => {
    const section = { name: "section", widget: "object", fields: [null] };
    const blocks = { name: "blocks", widget: "list", types: [section] };
    const file = { name: "about", fields: [blocks] };

    expect(() => normalizeCollection({ name: "pages", files: [file] })).toThrow(
      'File "about" in collection "pages".fields[0].types[0].fields[0] must be an object with a name string.',
    );
  });

  it("reports an invalid single field in a list", () => {
    const list = { name: "tags", widget: "list", field: null };

    expect(() => normalizeCollection({ name: "posts", fields: [list] })).toThrow(
      'Collection "posts".fields[0].field must be an object with a name string.',
    );
  });

  it("should support file collections", () => {
    expect(
      normalizeCollection({
        name: "pages",
        files: [{ name: "about", fields: [] }],
      }),
    ).toEqual([{ name: "about", fileCollection: "pages", widget: "root", fields: [] }]);
  });

  it("should support folder collections", () => {
    expect(
      normalizeCollection({
        name: "posts",
        fields: [],
      }),
    ).toEqual([
      {
        name: "posts",
        widget: "root",
        fields: [],
      },
    ]);
  });

  it("prefers files when both files and fields are provided", () => {
    expect(
      normalizeCollection({
        name: "settings",
        files: [{ name: "general", fields: [] }],
        fields: [],
      }),
    ).toEqual([{ name: "general", fileCollection: "settings", widget: "root", fields: [] }]);
  });
});

describe("Body field format selection", () => {
  const fields = [{ name: "body", widget: "richtext" }];

  it.each(["json", "yaml", "yml", "toml"])("keeps body for the %s extension", (extension) => {
    expect(normalizeCollection({ name: "posts", extension, fields })[0].fields).toEqual(fields);
  });

  it("uses each file path before the collection extension", () => {
    const [data, about] = normalizeCollection({
      name: "pages",
      extension: "md",
      files: [
        { name: "data", file: "data.json", fields },
        { name: "about", file: "about.md", fields },
      ],
    });

    expect(data.fields).toEqual(fields);
    expect(about.fields).toEqual([]);
  });

  it.each([
    ["json", "about.md", fields],
    ["yaml-frontmatter", "about.yaml", []],
  ] as const)("uses format %s before the file path", (format, file, expected) => {
    const [about] = normalizeCollection({
      name: "pages",
      format,
      files: [{ name: "about", file, fields }],
    });

    expect(about.fields).toEqual(expected);
  });
});
