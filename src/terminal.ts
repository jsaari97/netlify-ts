const UNSAFE_TERMINAL_CODES = new Set([
  0x061c, // Arabic letter mark
  0x200e, // left-to-right mark
  0x200f, // right-to-left mark
  0x2028, // line separator
  0x2029, // paragraph separator
]);

const isInRange = (code: number, start: number, end: number): boolean =>
  code >= start && code <= end;

const isControlCharacter = (code: number): boolean =>
  (code <= 0x1f && code !== 0x09 && code !== 0x0a) || isInRange(code, 0x7f, 0x9f);

const isBidiOrSeparator = (code: number): boolean =>
  UNSAFE_TERMINAL_CODES.has(code) ||
  isInRange(code, 0x202a, 0x202e) ||
  isInRange(code, 0x2066, 0x2069);

const isUnsafeTerminalCharacter = (code: number): boolean =>
  isControlCharacter(code) || isBidiOrSeparator(code);

// Escape control, escape, line separator and bidirectional characters so
// untrusted config values cannot drive terminal sequences or spoof output.
export const sanitizeTerminalText = (text: string): string => {
  let sanitized = "";
  for (const character of text) {
    const code = character.codePointAt(0);
    sanitized +=
      code !== undefined && isUnsafeTerminalCharacter(code)
        ? `\\u${code.toString(16).padStart(4, "0")}`
        : character;
  }
  return sanitized;
};

export const formatErrorMessage = (error: unknown): string =>
  sanitizeTerminalText(error instanceof Error ? error.message : String(error));
