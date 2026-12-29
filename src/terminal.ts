const isUnsafeTerminalCharacter = (code: number): boolean =>
  (code <= 0x1f && code !== 0x09 && code !== 0x0a) ||
  (code >= 0x7f && code <= 0x9f) ||
  code === 0x061c ||
  code === 0x200e ||
  code === 0x200f ||
  code === 0x2028 ||
  code === 0x2029 ||
  (code >= 0x202a && code <= 0x202e) ||
  (code >= 0x2066 && code <= 0x2069);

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
