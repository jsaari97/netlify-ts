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
