import type { TypedList } from "../types/widgets.js";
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

const getName = (name: string, capitalize: boolean, delimiter: string) => {
  const identifier = toDelimiter(capitalize ? toCapitalized(name) : name, delimiter);
  return !reservedNames.has(identifier) && /^[$_\p{ID_Start}]/u.test(identifier)
    ? identifier
    : `_${identifier}`;
};

const getWidgetName = (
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

const isListItem = (value: Widget["type"]): value is Widget =>
  typeof value === "object" && "type" in value;

const includeField = ({ name, type }: Widget): boolean => {
  // The Markdown body is stored separately from the front matter.
  if (name !== "body") return true;
  if (typeof type === "string" || isListItem(type)) return false;
  return Array.isArray(type) || type.kind !== "relation";
};

export const buildDefinitions = (collections: Widget[], options: NetlifyTsOptions = {}) => {
  const { label = DEFAULT_LABEL, capitalize = false, delimiter = DEFAULT_DELIMITER } = options;
  const definitions: Definition[] = [];
  const collectionNames = new Map<string, string>();

  const nameOf = (widget: Widget, parent: string) => {
    const name = getWidgetName(widget, label, capitalize, delimiter);
    return parent ? getName(`${parent}_${name}`, capitalize, delimiter) : name;
  };

  function propertiesOf(value: Widget["type"], name: string): Property[] {
    if (!Array.isArray(value)) throw new Error(`Expected an object for "${name}".`);
    return value.filter(includeField).map((field) => buildProperty(field, name));
  }

  function buildVariants(parent: string, { typeKey, variants }: TypedList): TypeNode {
    const interfaces = variants.map((variant): InterfaceDefinition => {
      const name = nameOf(variant, parent);
      const discriminator: Property = {
        name: typeKey,
        required: true,
        type: { kind: "literal", value: variant.name },
      };
      return {
        kind: "interface",
        name,
        properties: [discriminator, ...propertiesOf(variant.type, name)],
      };
    });

    // Emit nested definitions before the variant interfaces, in configuration order.
    definitions.push(...interfaces);
    return { kind: "union", members: interfaces.map(({ name }) => ({ kind: "reference", name })) };
  }

  function buildValue(value: Exclude<Widget["type"], Widget>, name: string): TypeNode {
    if (typeof value === "string") return { kind: "primitive", name: value };
    if (Array.isArray(value)) {
      definitions.push({ kind: "interface", name, properties: propertiesOf(value, name) });
      return { kind: "reference", name };
    }
    switch (value.kind) {
      case "relation":
        return value;
      case "typedList":
        return buildVariants(name, value);
      case "select": {
        const alias = getName(`${name}_options`, capitalize, delimiter);
        definitions.push({
          kind: "alias",
          name: alias,
          type: {
            kind: "union",
            members: value.options.map((option) => ({ kind: "literal", value: option })),
          },
        });
        return { kind: "reference", name: alias };
      }
    }
  }

  function buildProperty(widget: Widget, parent: string): Property {
    let item = widget;
    let name = nameOf(item, parent);
    let required = item.required;
    let dimensions = Number(item.multiple);

    // A single-field list uses the outer property name and the innermost item type.
    while (isListItem(item.type)) {
      item = item.type;
      name = nameOf(item, name);
      required &&= item.required;
      if (item.multiple) dimensions++;
    }

    let type = buildValue(item.type, name);
    for (let i = 0; i < dimensions; i++) type = { kind: "array", item: type };
    return { name: widget.name, required, type };
  }

  for (const collection of collections) {
    const name = nameOf(collection, "");
    collectionNames.set(collection.name, name);
    definitions.push({ kind: "interface", name, properties: propertiesOf(collection.type, name) });
  }

  return { definitions, collectionNames };
};
