import { DEFAULT_DELIMITER, DEFAULT_LABEL } from "../constants.js";
import type { Definition, InterfaceDefinition, Property, TypeNode } from "../types/definitions.js";
import type { Widget, NetlifyTsOptions } from "../types.js";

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

const isSelect = (value: Widget["type"]): value is (string | number)[] =>
  Array.isArray(value) && (typeof value[0] === "string" || typeof value[0] === "number");

const isTypedList = (value: Widget["type"]): value is [[string, ...Widget[]]] =>
  Array.isArray(value) && Array.isArray(value[0]);

const isObject = (value: Widget["type"]): value is Widget[] =>
  Array.isArray(value) && !isSelect(value) && !isTypedList(value);

export const buildDefinitions = (collections: Widget[], options: NetlifyTsOptions = {}) => {
  const { label = DEFAULT_LABEL, capitalize = false, delimiter = DEFAULT_DELIMITER } = options;
  const definitions: Definition[] = [];
  const collectionNames = new Map<string, string>();

  const nameOf = (widget: Widget, parent: string) => {
    const name = getWidgetName(widget, label, capitalize, delimiter);
    return parent ? getName(`${parent}_${name}`, capitalize, delimiter) : name;
  };

  function propertiesOf(widget: Widget, name: string): Property[] {
    if (!isObject(widget.type)) throw new Error(`Expected an object for "${widget.name}".`);
    return widget.type
      .filter((field) => field.name !== "body" || Array.isArray(field.type))
      .map((field) => buildProperty(field, name));
  }

  function buildVariants(parent: string, [key, ...variants]: [string, ...Widget[]]): TypeNode {
    const interfaces = variants.map((variant): InterfaceDefinition => {
      const name = nameOf(variant, parent);
      const discriminator: Property = {
        name: key,
        required: true,
        type: { kind: "literal", value: variant.name },
      };
      return {
        kind: "interface",
        name,
        properties: [discriminator, ...propertiesOf(variant, name)],
      };
    });

    // Emit nested definitions before the variant interfaces, in configuration order.
    definitions.push(...interfaces);
    return { kind: "union", members: interfaces.map(({ name }) => ({ kind: "reference", name })) };
  }

  function buildValue(item: Widget, name: string): TypeNode {
    const value = item.type;
    if (typeof value === "string") return { kind: "primitive", name: value };
    if ("kind" in value) return value;
    if (isTypedList(value)) return buildVariants(name, value[0]);
    if (isSelect(value)) {
      const alias = getName(`${name}_options`, capitalize, delimiter);
      definitions.push({
        kind: "alias",
        name: alias,
        type: {
          kind: "union",
          members: value.map((option) => ({ kind: "literal", value: option })),
        },
      });
      return { kind: "reference", name: alias };
    }

    definitions.push({ kind: "interface", name, properties: propertiesOf(item, name) });
    return { kind: "reference", name };
  }

  function buildProperty(widget: Widget, parent: string): Property {
    let item = widget;
    let name = nameOf(item, parent);
    let required = item.required;
    let dimensions = Number(item.multiple);

    // A single-field list uses the outer property name and the innermost item type.
    while (typeof item.type === "object" && "type" in item.type) {
      item = item.type;
      name = nameOf(item, name);
      required &&= item.required;
      if (item.multiple) dimensions++;
    }

    let type = buildValue(item, name);
    for (let i = 0; i < dimensions; i++) type = { kind: "array", item: type };
    return { name: widget.name, required, type };
  }

  for (const collection of collections) {
    const name = nameOf(collection, "");
    collectionNames.set(collection.name, name);
    definitions.push({ kind: "interface", name, properties: propertiesOf(collection, name) });
  }

  return { definitions, collectionNames };
};
