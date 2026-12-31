import { describe, expect, it } from "vitest";
import type { NetlifyTsOptions } from "../types.js";
import type { PrimitiveName, TypeNode, Reference } from "../types/definitions.js";
import type { Widget, WidgetType } from "../types/widgets.js";
import { buildDefinitions } from "./transform.js";

type WidgetInput = WidgetType | PrimitiveName | Widget[];
type WidgetOptions = Omit<Partial<Widget>, "kind" | "name" | "type">;

const widget = (name: string, type: WidgetInput, options: WidgetOptions = {}): Widget => ({
  name,
  type:
    typeof type === "string"
      ? { kind: "primitive", name: type }
      : Array.isArray(type)
        ? { kind: "fields", fields: type }
        : type,
  required: true,
  multiple: false,
  ...options,
  kind: "widget",
});
const list = (name: string, type: WidgetInput) => widget(name, type, { multiple: true });
const reference = (name: string): Reference => ({ kind: "reference", name });
const array = (item: TypeNode): TypeNode => ({ kind: "array", item });
const literal = (value: string | number): TypeNode => ({ kind: "literal", value });
const property = (name: string, type: TypeNode, required = true) => ({ name, type, required });
const text = { kind: "primitive", name: "string" } as const;
const bool = { kind: "primitive", name: "boolean" } as const;

const build = (fields: Widget[], options: NetlifyTsOptions = {}) =>
  buildDefinitions([widget("parent", fields)], options).definitions;

describe("Widget transformation", () => {
  it("uses the generated root name for collection lookup", () => {
    const { definitions, collectionNames } = buildDefinitions(
      [widget("posts", [widget("title", "string")], { singularLabel: "Post" })],
      { label: true },
    );

    expect(collectionNames.get("posts")).toBe("Post");
    expect(definitions).toEqual([
      { kind: "interface", name: "Post", properties: [property("title", text)] },
    ]);
  });

  it("registers duplicate file names only under their parent collections", () => {
    const { collectionNames, fileNames, definitions } = buildDefinitions([
      { ...widget("general", []), fileCollection: "settings" },
      { ...widget("general", []), fileCollection: "pages" },
      { ...widget("contact", []), fileCollection: "pages" },
    ]);

    expect(collectionNames.has("general")).toBe(false);
    expect(collectionNames.get("contact")).toBe("contact");
    expect(fileNames.get("settings")?.get("general")).toBe("settings_general");
    expect(fileNames.get("pages")?.get("general")).toBe("pages_general");
    expect(definitions.map(({ name }) => name)).toEqual([
      "settings_general",
      "pages_general",
      "contact",
    ]);
  });

  it.each(["string", "boolean", "number", "any"] as const)(
    "keeps %s fields and their arrays",
    (name) => {
      const type = { kind: "primitive", name } as const;

      expect(build([widget("value", name), list("items", name)])).toEqual([
        {
          kind: "interface",
          name: "parent",
          properties: [property("value", type), property("items", array(type))],
        },
      ]);
    },
  );

  describe("Fields named body", () => {
    it("keeps nested body and sibling fields", () => {
      const section = widget("section", [widget("body", "string"), widget("title", "string")]);

      expect(build([section])[0]).toEqual({
        kind: "interface",
        name: "parent_section",
        properties: [property("body", text), property("title", text)],
      });
    });

    it.each([
      [widget("body", []), reference("parent_body")],
      [list("body", [widget("title", "string")]), array(reference("parent_body"))],
      [widget("body", { kind: "select", options: ["a"] }), reference("parent_body_options")],
      [
        list("body", { kind: "typedList", typeKey: "type", variants: [widget("hero", [])] }),
        array({ kind: "union", members: [reference("parent_body_hero")] }),
      ],
    ] as const)("keeps the generated type for %j", (field, type) => {
      expect(build([field]).at(-1)).toEqual({
        kind: "interface",
        name: "parent",
        properties: [property("body", type)],
      });
    });
  });

  it("makes the outer list optional when an intermediate list is optional", () => {
    const row = widget("row", widget("cell", "string"), { multiple: true, required: false });

    expect(build([list("grid", row)])).toEqual([
      {
        kind: "interface",
        name: "parent",
        properties: [property("grid", array(array(text)), false)],
      },
    ]);
  });

  it("keeps an optional array relation unresolved until all collections are available", () => {
    const relation = { kind: "relation", collection: "posts", field: "some.path" } as const;
    const field = widget("items", relation, { required: false, multiple: true });

    expect(build([field])).toEqual([
      {
        kind: "interface",
        name: "parent",
        properties: [property("items", array(relation), false)],
      },
    ]);
  });

  it.each(["profile", "snippet"])("emits the %s interface before its parent", (name) => {
    expect(build([widget(name, [widget("name", "string"), widget("active", "boolean")])])).toEqual([
      {
        kind: "interface",
        name: `parent_${name}`,
        properties: [property("name", text), property("active", bool)],
      },
      {
        kind: "interface",
        name: "parent",
        properties: [property(name, reference(`parent_${name}`))],
      },
    ]);
  });

  it.each([true, false])(
    "tracks required flags in single-field lists (required: %s)",
    (required) => {
      expect(build([list("flags", widget("value", "boolean", { required }))])).toEqual([
        {
          kind: "interface",
          name: "parent",
          properties: [property("flags", array(bool), required)],
        },
      ]);
    },
  );

  it("preserves nested primitive list levels", () => {
    expect(build([list("flags", list("item", "boolean"))])).toEqual([
      { kind: "interface", name: "parent", properties: [property("flags", array(array(bool)))] },
    ]);
  });

  it.each([
    [undefined, "parent_child_grandchild_item"],
    ["", "parentchildgrandchilditem"],
    ["__", "parent__child__grandchild__item"],
  ])("passes delimiter %j through nested single-field lists", (delimiter, name) => {
    const item = widget("item", [widget("prop", "string")]);

    expect(build([list("child", list("grandchild", item))], { delimiter })).toEqual([
      { kind: "interface", name, properties: [property("prop", text)] },
      {
        kind: "interface",
        name: "parent",
        properties: [property("child", array(array(reference(name))))],
      },
    ]);
  });

  it("keeps the names and optionality of nested lists of objects", () => {
    const row = widget("row", [widget("label", "string")], { multiple: true, required: false });
    const child = list("child", [widget("title", "string"), list("items", row)]);

    expect(build([child])).toEqual([
      { kind: "interface", name: "parent_child_items_row", properties: [property("label", text)] },
      {
        kind: "interface",
        name: "parent_child",
        properties: [
          property("title", text),
          property("items", array(array(reference("parent_child_items_row"))), false),
        ],
      },
      {
        kind: "interface",
        name: "parent",
        properties: [property("child", array(reference("parent_child")))],
      },
    ]);
  });

  it("builds a single-field list of objects with nested fields", () => {
    const item = widget("item", [widget("prop", "boolean")]);
    const child = list("child", list("grandchild", [item]));

    expect(build([child])).toEqual([
      {
        kind: "interface",
        name: "parent_child_grandchild_item",
        properties: [property("prop", bool)],
      },
      {
        kind: "interface",
        name: "parent_child_grandchild",
        properties: [property("item", reference("parent_child_grandchild_item"))],
      },
      {
        kind: "interface",
        name: "parent",
        properties: [property("child", array(array(reference("parent_child_grandchild"))))],
      },
    ]);
  });

  it.each([
    ["one", "two"],
    [1, 2],
    ["one", 2],
  ])("preserves select literals %s and %s", (a, b) => {
    expect(build([widget("name", { kind: "select", options: [a, b] })])).toEqual([
      {
        kind: "alias",
        name: "parent_name_options",
        type: { kind: "union", members: [literal(a), literal(b)] },
      },
      {
        kind: "interface",
        name: "parent",
        properties: [property("name", reference("parent_name_options"))],
      },
    ]);
  });

  it.each([
    [{ label: true }, { singularLabel: "User", label: "Users" }, "parent_User"],
    [{ label: true }, { label: "Users" }, "parent_Users"],
    [{ label: true }, {}, "parent_users"],
    [{ capitalize: true }, {}, "Parent_Users"],
    [{ capitalize: true, label: true }, { singularLabel: "User" }, "Parent_User"],
    [{ delimiter: "__" }, {}, "parent__users"],
  ] as const)("applies naming options %j and labels %j", (options, labels, name) => {
    const users = widget("users", [widget("name", "string")], { multiple: true, ...labels });

    expect(build([users], options)).toEqual([
      { kind: "interface", name, properties: [property("name", text)] },
      {
        kind: "interface",
        name: "capitalize" in options && options.capitalize ? "Parent" : "parent",
        properties: [property("users", array(reference(name)))],
      },
    ]);
  });

  it.each([false, true])("keeps variant names as discriminators with label=%s", (label) => {
    const one = widget("one", [widget("nested", [widget("title", "string")])], {
      label: "type one",
    });
    const two = widget("two", [widget("id", { kind: "select", options: [1, 2] })], {
      label: "type two",
    });
    const first = label ? "parent_list_typeOne" : "parent_list_one";
    const second = label ? "parent_list_typeTwo" : "parent_list_two";

    expect(
      build([list("list", { kind: "typedList", typeKey: "__typename", variants: [one, two] })], {
        label,
      }),
    ).toEqual([
      { kind: "interface", name: first + "_nested", properties: [property("title", text)] },
      {
        kind: "alias",
        name: second + "_id_options",
        type: { kind: "union", members: [literal(1), literal(2)] },
      },
      {
        kind: "interface",
        name: first,
        properties: [
          property("__typename", literal("one")),
          property("nested", reference(first + "_nested")),
        ],
      },
      {
        kind: "interface",
        name: second,
        properties: [
          property("__typename", literal("two")),
          property("id", reference(second + "_id_options")),
        ],
      },
      {
        kind: "interface",
        name: "parent",
        properties: [
          property(
            "list",
            array({ kind: "union", members: [reference(first), reference(second)] }),
          ),
        ],
      },
    ]);
  });
});
