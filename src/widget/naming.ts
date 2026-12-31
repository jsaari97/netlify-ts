import { DEFAULT_DELIMITER, DEFAULT_LABEL } from "../constants.js";
import type { NetlifyTsOptions, Widget } from "../types.js";

// Avoid names that TypeScript cannot declare or reference as types.
const reservedNames = new Set(
  `any await bigint boolean break case catch class const continue debugger default delete
   do else enum export extends false finally for function if implements import in infer instanceof
   interface keyof let never new null number object package private protected public readonly return static
   string super switch symbol this throw true try typeof undefined unique unknown var void while with yield`.split(
    /\s+/,
  ),
);

const IDENTIFIER_START = /^[$_\p{ID_Start}]/u;
const INVALID_DELIMITER_CHARACTER = /[^$\p{ID_Continue}\u200C\u200D]/u;

export const validateDelimiter = (delimiter: string): void => {
  if (INVALID_DELIMITER_CHARACTER.test(delimiter)) {
    throw new Error(
      "Invalid delimiter. Use characters permitted in TypeScript identifiers or an empty string.",
    );
  }
};

export const toCamelCase = (str: string): string =>
  str.replace(/[^a-z\d]+([a-z\d])/gi, (_match, char) => char.toUpperCase());

export const toCapitalized = (str: string) =>
  str.replace(
    /(^|[^a-z\d])([a-z\d])/gi,
    (_match, delimiter, char) => `${delimiter}${char.toUpperCase()}`,
  );

export const toDelimiter = (str: string, delimiter: string) =>
  str.replace(/[^a-z\d]+/gi, () => delimiter);

type NamingSource = Pick<Widget, "name" | "label" | "singularLabel">;

export interface GeneratedName {
  readonly value: string;
  readonly parts: readonly string[];
}

export const createNaming = ({
  label = DEFAULT_LABEL,
  capitalize = false,
  delimiter = DEFAULT_DELIMITER,
}: NetlifyTsOptions) => {
  const sourceName = (widget: NamingSource): string =>
    label ? toCamelCase(widget.singularLabel || widget.label || widget.name) : widget.name;

  const formatPart = (part: string): string =>
    toDelimiter(capitalize ? toCapitalized(part) : part, delimiter);

  const formatName = (parts: readonly string[]): GeneratedName => {
    const formattedParts = parts.map(formatPart);
    const formatted = formattedParts.join(delimiter);

    // Keep a reserved root segment's prefix on nested names.
    const hasReservedRoot = reservedNames.has(formattedParts[0] ?? "");

    // Empty delimiters can join parts into a keyword, e.g. "i" + "f" -> "if".
    const isReserved = hasReservedRoot || reservedNames.has(formatted);
    const value = isReserved || !IDENTIFIER_START.test(formatted) ? `_${formatted}` : formatted;

    return { value, parts };
  };

  const nameOf = (widget: NamingSource, parent?: GeneratedName): GeneratedName =>
    formatName([...(parent?.parts ?? []), sourceName(widget)]);

  const optionsName = (name: GeneratedName): GeneratedName =>
    formatName([...name.parts, "options"]);

  return { nameOf, optionsName };
};
