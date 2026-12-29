import { DEFAULT_DELIMITER, DEFAULT_LABEL } from "../constants.js";
import type { NetlifyTsOptions, Widget } from "../types.js";

// Module keywords and built-in types cannot be used as interface names.
const reservedNames = new Set(
  `any await bigint boolean break case catch class const continue debugger default delete
   do else enum export extends false finally for function if implements import in instanceof
   interface let never new null number object package private protected public return static
   string super switch symbol this throw true try typeof undefined unknown var void while with yield`.split(
    /\s+/,
  ),
);

export const toCamelCase = (str: string): string =>
  str.replace(/([^a-z\d]+)([a-z\d])/gi, (match, delimiter, char) => char.toUpperCase());

export const toCapitalized = (str: string) =>
  str.replace(
    /(^|[^a-z\d])([a-z\d])/gi,
    (match, delimiter, char) => `${delimiter}${char.toUpperCase()}`,
  );

export const toDelimiter = (str: string, delimiter: string) =>
  str.replace(/[^a-z\d]+/gi, () => delimiter);

export const createNaming = ({
  label = DEFAULT_LABEL,
  capitalize = false,
  delimiter = DEFAULT_DELIMITER,
}: NetlifyTsOptions) => {
  const identifier = (name: string) => {
    const formatted = toDelimiter(capitalize ? toCapitalized(name) : name, delimiter);
    if (reservedNames.has(formatted) || !/^[$_\p{ID_Start}]/u.test(formatted)) {
      return `_${formatted}`;
    }
    return formatted;
  };

  const nameOf = (widget: Widget, parent = "") => {
    const source = label
      ? toCamelCase(widget.singularLabel || widget.label || widget.name)
      : widget.name;
    const name = identifier(source);
    return parent ? identifier(`${parent}_${name}`) : name;
  };

  const optionsName = (name: string) => identifier(`${name}_options`);
  return { nameOf, optionsName };
};
