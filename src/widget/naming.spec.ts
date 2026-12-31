import { describe, expect, it } from "vitest";
import type { Widget } from "../types.js";
import {
  createNaming,
  toCamelCase,
  toCapitalized,
  toDelimiter,
  validateDelimiter,
} from "./naming.js";

const widget = (name: string): Widget => ({
  kind: "widget",
  name,
  required: true,
  multiple: false,
  type: { kind: "primitive", name: "string" },
});

describe("toCamelCase", () => {
  it("should camelCase words separated by any non-alphanumeric characters", () => {
    const str = "this is  a_string.with!non-alphanumeric#delimiters";

    expect(toCamelCase(str)).toBe("thisIsAStringWithNonAlphanumericDelimiters");
  });
});

describe("toCapitalized", () => {
  it("should capitalize words separated by any non-alphanumeric characters", () => {
    const str = "this is  a_string.with!non-alphanumeric#delimiters";

    expect(toCapitalized(str)).toBe("This Is  A_String.With!Non-Alphanumeric#Delimiters");
  });
});

describe("toDelimiter", () => {
  it("replace any non-alphanumeric character with custom delimiter", () => {
    const str = "this is  a_string.with!non-alphanumeric#delimiters";

    expect(toDelimiter(str, "_")).toBe("this_is_a_string_with_non_alphanumeric_delimiters");
  });
});

describe("validateDelimiter", () => {
  it.each(["", "$", "_", "__", "é"])("accepts valid delimiter %j", (delimiter) => {
    expect(() => validateDelimiter(delimiter)).not.toThrow();
  });

  it.each(["-", ".", " "])("rejects invalid delimiter %j", (delimiter) => {
    expect(() => validateDelimiter(delimiter)).toThrow("Invalid delimiter");
  });
});

describe("createNaming", () => {
  it("formats nested names with the configured delimiter", () => {
    const naming = createNaming({ delimiter: "__" });
    const parent = naming.nameOf(widget("parent"));
    const child = naming.nameOf(widget("child"), parent);

    expect(parent.value).toBe("parent");
    expect(child).toEqual({ value: "parent__child", parts: ["parent", "child"] });
  });

  it("keeps part boundaries when a raw part ends with punctuation", () => {
    const naming = createNaming({ delimiter: "é" });
    const parent = naming.nameOf(widget("parent-"));
    const child = naming.nameOf(widget("child"), parent);

    expect(parent.value).toBe("parenté");
    expect(child.value).toBe("parentééchild");
  });

  it("keeps the identifier prefix on names starting with a reserved word", () => {
    const naming = createNaming({ delimiter: "__" });
    const parent = naming.nameOf(widget("class"));
    const child = naming.nameOf(widget("field"), parent);

    expect(parent.value).toBe("_class");
    expect(child.value).toBe("_class__field");
  });

  it("prefixes a keyword formed by joining parts with an empty delimiter", () => {
    const naming = createNaming({ delimiter: "" });
    const parent = naming.nameOf(widget("i"));
    const child = naming.nameOf(widget("f"), parent);

    expect(child.value).toBe("_if");
  });

  it("formats options with capitalization and delimiter", () => {
    const naming = createNaming({ capitalize: true, delimiter: "__" });
    const name = naming.nameOf(widget("posts"));

    expect(name.value).toBe("Posts");
    expect(naming.optionsName(name)).toEqual({
      value: "Posts__Options",
      parts: ["posts", "options"],
    });
  });
});
