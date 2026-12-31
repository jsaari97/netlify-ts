import { describe, expect, it } from "vitest";
import { render, renderDefinition, renderType } from "./render.js";

describe("TypeScript rendering", () => {
  it("preserves punctuation, escapes and spaces in select values", () => {
    const values = ["one; two", "{ value  }", 'say "yes; please"', "~posts/id", 3];

    expect(
      renderDefinition({
        kind: "alias",
        name: "Choice",
        type: { kind: "union", members: values.map((value) => ({ kind: "literal", value })) },
      }),
    ).toBe(
      'export type Choice = "one; two" | "{ value  }" | "say \\"yes; please\\"" | "~posts/id" | 3;',
    );
  });

  it("quotes property keys and keeps the optional marker outside the quotes", () => {
    expect(
      renderDefinition({
        kind: "interface",
        name: "A",
        properties: [
          { name: "a; b", required: false, type: { kind: "primitive", name: "string" } },
          { name: "kind", required: true, type: { kind: "literal", value: "{ x; y  }" } },
        ],
      }),
    ).toBe('export interface A {\n  "a; b"?: string;\n  kind: "{ x; y  }";\n}');
  });

  it("groups a union before adding array dimensions", () => {
    expect(
      renderType({
        kind: "array",
        item: {
          kind: "array",
          item: {
            kind: "union",
            members: [
              { kind: "reference", name: "Text" },
              { kind: "reference", name: "Image" },
            ],
          },
        },
      }),
    ).toBe("(Text | Image)[][]");
  });

  it("preserves the header, spacing and final newline", () => {
    expect(
      render([
        { kind: "interface", name: "Empty", properties: [] },
        { kind: "alias", name: "Id", type: { kind: "primitive", name: "number" } },
      ]),
    ).toBe("/* eslint-disable */\nexport interface Empty {}\n\nexport type Id = number;\n");
  });
});

describe("TypeScript declarations", () => {
  it("renders a multiline interface with a semicolon after each property", () => {
    expect(
      renderDefinition({
        kind: "interface",
        name: "Person",
        properties: [
          { name: "name", required: true, type: { kind: "primitive", name: "string" } },
          { name: "age", required: true, type: { kind: "primitive", name: "number" } },
        ],
      }),
    ).toBe("export interface Person {\n  name: string;\n  age: number;\n}");
  });

  it("distinguishes numeric and string literals", () => {
    expect(
      renderType({
        kind: "union",
        members: [
          { kind: "literal", value: 1 },
          { kind: "literal", value: "1" },
        ],
      }),
    ).toBe('1 | "1"');
  });

  it("escapes quotes in property names", () => {
    expect(
      renderDefinition({
        kind: "interface",
        name: "Post",
        properties: [
          { name: 'say "hello"', required: true, type: { kind: "primitive", name: "boolean" } },
        ],
      }),
    ).toBe('export interface Post {\n  "say \\"hello\\"": boolean;\n}');
  });

  it("renders optional reference arrays without extra parentheses", () => {
    expect(
      renderDefinition({
        kind: "interface",
        name: "Book",
        properties: [
          {
            name: "authors",
            required: false,
            type: { kind: "array", item: { kind: "reference", name: "Author" } },
          },
        ],
      }),
    ).toBe("export interface Book {\n  authors?: Author[];\n}");
  });

  it("keeps the existing empty file output", () => {
    expect(render([])).toBe("/* eslint-disable */\n\n");
  });
});
