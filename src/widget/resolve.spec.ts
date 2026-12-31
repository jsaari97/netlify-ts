import { describe, expect, it, test } from "vitest";
import type { Field } from "../types.js";
import type { PrimitiveName } from "../types/definitions.js";
import type { Widget, WidgetType } from "../types/widgets.js";
import { resolveWidget, resolveType } from "./resolve.js";

const primitive = (name: PrimitiveName) => ({ kind: "primitive", name }) as const;
type WidgetOptions = Omit<Partial<Widget>, "kind" | "name" | "type">;
const widget = (name: string, type: WidgetType, options: WidgetOptions = {}): Widget => ({
  name,
  type,
  required: true,
  multiple: false,
  ...options,
  kind: "widget",
});
const fields = (...items: Widget[]) => ({ kind: "fields", fields: items }) as const;

describe("Resolve widget shape", () => {
  describe("multiple property", () => {
    it('should be false if "multiple" prop falsy', () => {
      expect(resolveWidget()({ name: "name", widget: "string" }).multiple).toBe(false);
    });

    it('should be true if "multiple" prop true', () => {
      expect(
        resolveWidget()({ name: "name", widget: "select", multiple: true, options: [] }).multiple,
      ).toBe(true);
    });

    it('should be true if "list" widget type', () => {
      expect(resolveWidget()({ name: "name", widget: "list" }).multiple).toBe(true);
    });

    it('should be true if "image" widget with external media library', () => {
      expect(
        resolveWidget({ externalMediaLibrary: true })({
          name: "name",
          widget: "image",
          media_library: { config: { multiple: true } },
        }).multiple,
      ).toBe(true);
    });

    it('should be true if "file" widget with external media library', () => {
      expect(
        resolveWidget({ externalMediaLibrary: true })({
          name: "name",
          widget: "file",
          media_library: { config: { multiple: true } },
        }).multiple,
      ).toBe(true);
    });

    it('should be false if "file" widget without external media library', () => {
      expect(
        resolveWidget({ externalMediaLibrary: false })({
          name: "name",
          widget: "file",
          media_library: { config: { multiple: true } },
        }).multiple,
      ).toBe(false);
    });

    it('should be false if "file" widget with external media library but no "multiple" config', () => {
      expect(
        resolveWidget({ externalMediaLibrary: true })({
          name: "name",
          widget: "file",
        }).multiple,
      ).toBe(false);
    });
  });

  describe("required property", () => {
    it("should be true by default", () => {
      expect(resolveWidget()({ name: "name", widget: "string" }).required).toBe(true);
    });

    it("should be true if value truthy", () => {
      expect(resolveWidget()({ name: "name", widget: "string", required: true }).required).toBe(
        true,
      );
    });

    it("should be false if value is false", () => {
      expect(resolveWidget()({ name: "name", widget: "string", required: false }).required).toBe(
        false,
      );
    });
  });
});

describe("Resolve widget type", () => {
  describe("string", () => {
    it("should return string if widget equals string", () => {
      expect(resolveType({ name: "name", widget: "string" })).toEqual(primitive("string"));
    });
  });

  describe("number", () => {
    it("should return number if no value_type", () => {
      expect(resolveType({ name: "name", widget: "number" })).toEqual(primitive("number"));
    });

    it("should return number if value_type is int or float", () => {
      expect(resolveType({ name: "name", widget: "number", value_type: "int" })).toEqual(
        primitive("number"),
      );
      expect(resolveType({ name: "name", widget: "number", value_type: "float" })).toEqual(
        primitive("number"),
      );
    });

    it("should return number if value_type is invalid", () => {
      // oxlint-disable-next-line typescript/no-explicit-any
      expect(resolveType({ name: "name", widget: "number", value_type: "number" as any })).toEqual(
        primitive("number"),
      );
    });
  });

  test("boolean", () => {
    expect(resolveType({ name: "name", widget: "boolean" })).toEqual(primitive("boolean"));
  });

  test("hidden", () => {
    expect(resolveType({ name: "name", widget: "hidden" })).toEqual(primitive("any"));
  });

  test("uses any for an unknown widget", () => {
    const field = { name: "name", widget: "custom" } as unknown as Field;
    expect(resolveType(field)).toEqual(primitive("any"));
  });

  test("markdown", () => {
    expect(resolveType({ name: "name", widget: "markdown" })).toEqual(primitive("string"));
  });

  test("file", () => {
    expect(resolveType({ name: "name", widget: "file" })).toEqual(primitive("string"));
  });

  test("relation", () => {
    expect(
      resolveType({
        name: "name",
        widget: "relation",
        collection: "collection",
        value_field: "name.first",
      }),
    ).toEqual({
      kind: "relation",
      single: "required",
      collection: "collection",
      field: "name.first",
    });
  });

  test("map", () => {
    expect(resolveType({ name: "name", widget: "map" })).toEqual(primitive("string"));
  });

  describe("code", () => {
    it("should return object by default", () => {
      expect(resolveType({ name: "name", widget: "code" })).toEqual({
        kind: "fields",
        fields: [
          {
            kind: "widget",
            name: "code",
            type: primitive("string"),
            required: true,
            multiple: false,
          },
          {
            kind: "widget",
            name: "lang",
            type: primitive("string"),
            required: false,
            multiple: false,
          },
        ],
      });
    });

    it("should return string by default", () => {
      expect(resolveType({ name: "name", widget: "code", output_code_only: true })).toEqual(
        primitive("string"),
      );
    });

    it("should return custom object if 'keys' exists", () => {
      expect(
        resolveType({ name: "name", widget: "code", keys: { code: "echo", lang: "bash" } }),
      ).toEqual({
        kind: "fields",
        fields: [
          {
            kind: "widget",
            name: "echo",
            type: primitive("string"),
            required: true,
            multiple: false,
          },
          {
            kind: "widget",
            name: "bash",
            type: primitive("string"),
            required: false,
            multiple: false,
          },
        ],
      });
    });
  });

  describe("list", () => {
    it("should return string type if no field or fields prop provided", () => {
      expect(
        resolveType({
          name: "name",
          widget: "list",
        }),
      ).toEqual(primitive("string"));
    });

    it("keeps the primitive child of a single-field list", () => {
      expect(
        resolveType({
          name: "name",
          widget: "list",
          field: { name: "child", widget: "boolean" },
        }),
      ).toMatchObject(widget("child", primitive("boolean")));
    });

    it("should be optional if primitive field is", () => {
      expect(
        resolveType({
          name: "name",
          widget: "list",
          field: { name: "child", widget: "boolean", required: false },
        }),
      ).toMatchObject(widget("child", primitive("boolean"), { required: false }));
    });

    it("should return object if field is of type object", () => {
      expect(
        resolveType({
          name: "name",
          widget: "list",
          field: { name: "child", widget: "object", fields: [{ name: "prop", widget: "boolean" }] },
        }),
      ).toEqual(widget("child", fields(widget("prop", primitive("boolean")))));
    });

    it("should resolve nested single lists", () => {
      expect(
        resolveType({
          name: "parent",
          widget: "list",
          field: {
            name: "child",
            widget: "list",
            field: {
              name: "grandchild",
              widget: "list",
              field: {
                name: "prop",
                widget: "string",
              },
            },
          },
        }),
      ).toEqual(
        widget(
          "child",
          widget("grandchild", widget("prop", primitive("string")), { multiple: true }),
          { multiple: true },
        ),
      );
    });

    it("should resolve nested single lists with special", () => {
      expect(
        resolveType({
          name: "parent",
          widget: "list",
          field: {
            name: "child",
            widget: "list",
            field: {
              name: "grandchild",
              widget: "list",
              field: {
                name: "obj",
                widget: "object",
                fields: [{ name: "prop", widget: "string" }],
              },
            },
          },
        }),
      ).toEqual(
        widget(
          "child",
          widget("grandchild", widget("obj", fields(widget("prop", primitive("string")))), {
            multiple: true,
          }),
          { multiple: true },
        ),
      );
    });

    it("should return list of child fields if fields is set", () => {
      expect(
        resolveType({
          name: "name",
          widget: "list",
          fields: [{ name: "child", widget: "string" }],
        }),
      ).toEqual(fields(widget("child", primitive("string"))));
    });

    describe("typed", () => {
      it("should resolve typed list", () => {
        expect(
          resolveType({
            name: "name",
            widget: "list",
            types: [
              { name: "one", widget: "object", fields: [{ name: "key", widget: "string" }] },
              { name: "two", widget: "object", fields: [{ name: "id", widget: "string" }] },
            ],
          }),
        ).toEqual({
          kind: "typedList",
          typeKey: "type",
          variants: [
            widget("one", fields(widget("key", primitive("string")))),
            widget("two", fields(widget("id", primitive("string")))),
          ],
        });
      });

      it("should respect typeKey", () => {
        expect(
          resolveType({
            name: "name",
            widget: "list",
            typeKey: "kind",
            types: [
              { name: "one", widget: "object", fields: [{ name: "key", widget: "string" }] },
              { name: "two", widget: "object", fields: [{ name: "id", widget: "string" }] },
            ],
          }),
        ).toEqual({
          kind: "typedList",
          typeKey: "kind",
          variants: [
            widget("one", fields(widget("key", primitive("string")))),
            widget("two", fields(widget("id", primitive("string")))),
          ],
        });
      });
    });
  });

  describe("select", () => {
    it("should resolve primitive options", () => {
      expect(
        resolveType({ name: "name", widget: "select", options: ["one", "two", "three"] }),
      ).toEqual({ kind: "select", options: ["one", "two", "three"] });
    });

    it("should resolve key-value options", () => {
      expect(
        resolveType({
          name: "name",
          widget: "select",
          options: [
            { label: "Label", value: "one" },
            { label: "Label", value: "two" },
            { label: "Label", value: "three" },
          ],
        }),
      ).toEqual({ kind: "select", options: ["one", "two", "three"] });
    });

    it("should resolve numeric options", () => {
      expect(resolveType({ name: "name", widget: "select", options: [1, 2, 3] })).toEqual({
        kind: "select",
        options: [1, 2, 3],
      });
    });

    it("should resolve key-value numeric options", () => {
      expect(
        resolveType({
          name: "name",
          widget: "select",
          options: [
            { label: "Label", value: 1 },
            { label: "Label", value: 2 },
            { label: "Label", value: 3 },
          ],
        }),
      ).toEqual({ kind: "select", options: [1, 2, 3] });
    });
  });

  describe("object", () => {
    it("should resolve multiple fields", () => {
      expect(
        resolveType({
          name: "name",
          widget: "object",
          fields: [
            { name: "one", widget: "string" },
            { name: "two", widget: "boolean" },
          ],
        }),
      ).toEqual(fields(widget("one", primitive("string")), widget("two", primitive("boolean"))));
    });
  });
});

it.each([undefined, "richtext", "uuid"] as const)("resolves widget %s to string", (widget) => {
  expect(resolveType({ name: "value", widget })).toEqual(primitive("string"));
});
