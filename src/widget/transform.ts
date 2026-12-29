import { DEFAULT_DELIMITER, DEFAULT_LABEL } from "../constants.js";
import type { Widget } from "../types.js";

// Module keywords and built-in types cannot be used as interface names.
const reservedNames = new Set(
  `any await bigint boolean break case catch class const continue debugger default delete
   do else enum export extends false finally for function if implements import in instanceof
   interface let never new null number object package private protected public return static
   string super switch symbol this throw true try typeof undefined unknown var void while with yield`.split(
    /\s+/,
  ),
);

export const getName = (name: string, capitalize: boolean, delimiter: string) => {
  const identifier = toDelimiter(capitalize ? toCapitalized(name) : name, delimiter);
  return !reservedNames.has(identifier) && /^[$_\p{ID_Start}]/u.test(identifier)
    ? identifier
    : `_${identifier}`;
};

export const getWidgetName = (
  widget: Widget,
  useLabel: boolean,
  capitalize: boolean,
  delimiter: string,
): string =>
  getName(
    useLabel ? toCamelCase(widget.singularLabel || widget.label || widget.name) : widget.name,
    capitalize,
    delimiter,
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

export const propertyKey = (name: string): string =>
  /^[a-zA-Z_$][\w$]*$/.test(name) ? name : JSON.stringify(name);

export const wrapEnum = (item: number | string): string =>
  typeof item === "number" ? String(item) : JSON.stringify(item);

export interface TransformState {
  prefix?: string;
  label?: boolean;
  capitalize?: boolean;
  delimiter?: string;
}

type TypeArray = [properties: string[], declarations: string[]];

const isSelect = (value: Widget["type"]): value is (string | number)[] =>
  Array.isArray(value) && (typeof value[0] === "string" || typeof value[0] === "number");

const isTypedList = (value: Widget["type"]): value is [[string, ...Widget[]]] =>
  Array.isArray(value) && Array.isArray(value[0]);

const interfaceDeclaration = (name: string, fields: string[]) => {
  const body = fields.length ? ` ${fields.join(" ")} ` : "";
  return `interface ${name} {${body}}`;
};

export const transformType = ({
  prefix = "",
  label = DEFAULT_LABEL,
  capitalize = false,
  delimiter = DEFAULT_DELIMITER,
}: TransformState = {}) => {
  const nameOf = (widget: Widget, parent: string) => {
    const name = getWidgetName(widget, label, capitalize, delimiter);
    return parent ? getName(`${parent}_${name}`, capitalize, delimiter) : name;
  };

  const fieldsOf = (fields: Widget[], parent: string): TypeArray =>
    fields.reduce(transformType({ prefix: parent, label, capitalize, delimiter }), [[], []]);

  const renderVariants = (parent: string, [key, ...variants]: [string, ...Widget[]]) => {
    const names: string[] = [];
    const nested: string[] = [];
    const interfaces: string[] = [];

    for (const variant of variants) {
      const name = nameOf(variant, parent);
      if (!Array.isArray(variant.type) || isSelect(variant.type) || isTypedList(variant.type)) {
        throw new Error(`List variant "${variant.name}" must be an object.`);
      }
      const [fields, declarations] = fieldsOf(variant.type, name);
      const discriminator = `${propertyKey(key)}: ${wrapEnum(variant.name)};`;
      names.push(name);
      nested.push(...declarations);
      interfaces.push(interfaceDeclaration(name, [discriminator, ...fields]));
    }

    return { type: `(${names.join(" | ")})`, declarations: [...nested, ...interfaces] };
  };

  return ([properties, declarations]: TypeArray, widget: Widget): TypeArray => {
    if (widget.name === "body" && !Array.isArray(widget.type)) return [properties, declarations];

    // A single-field list keeps the outer key and adds one dimension per list.
    let item = widget;
    let name = nameOf(item, prefix);
    let required = item.required;
    let suffix = item.multiple ? "[]" : "";
    while (typeof item.type === "object" && !Array.isArray(item.type)) {
      item = item.type;
      name = nameOf(item, name);
      required &&= item.required;
      if (item.multiple) suffix += "[]";
    }

    const property = (type: string, nested: string[] = []): TypeArray => {
      const key = propertyKey(widget.name) + (required ? "" : "?");
      return [
        [...properties, `${key}: ${type}${suffix};`],
        [...declarations, ...nested],
      ];
    };

    const value = item.type;
    if (typeof value === "string") return property(value);

    if (isSelect(value)) {
      const alias = getName(`${name}_options`, capitalize, delimiter);
      const options = value.map(wrapEnum).join(" | ");
      return property(alias, [`type ${alias} = ${options};`]);
    }

    if (isTypedList(value)) {
      const variants = renderVariants(name, value[0]);
      return property(variants.type, variants.declarations);
    }

    const [fields, nested] = fieldsOf(value, name);
    const interfaces = [...nested, interfaceDeclaration(name, fields)];
    return prefix ? property(name, interfaces) : [properties, [...declarations, ...interfaces]];
  };
};
