import { describe, expect, it } from "vitest";
import { formatErrorMessage, sanitizeTerminalText } from "./terminal.js";

describe("Terminal text sanitization", () => {
  it("escapes escape sequences while preserving readable text", () => {
    const message = 'bad "name" \u001b]52;c;ZWV2aWw=\u0007\nnext\tline';

    expect(formatErrorMessage(new Error(message))).toBe(
      'bad "name" \\u001b]52;c;ZWV2aWw=\\u0007\nnext\tline',
    );
  });

  it("sanitizes string errors too", () => {
    expect(formatErrorMessage("failed\u009b2J")).toBe("failed\\u009b2J");
  });

  it.each([
    ["\u0000", "\\u0000"],
    ["\r", "\\u000d"],
    ["\u007f", "\\u007f"],
    ["\u061c", "\\u061c"],
    ["\u2028", "\\u2028"],
    ["\u202e", "\\u202e"],
    ["\u2066", "\\u2066"],
  ])("escapes unsafe character %j", (input, expected) => {
    expect(sanitizeTerminalText(input)).toBe(expected);
  });
});
