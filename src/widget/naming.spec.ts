import { describe, expect, it } from "vitest";
import { toCamelCase, toCapitalized, toDelimiter } from "./naming.js";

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
