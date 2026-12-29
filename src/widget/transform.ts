import type { TypedList } from "../types/widgets.js";
import { createNaming } from "./naming.js";
import type { Definition, InterfaceDefinition, Property, TypeNode } from "../types/definitions.js";
import type { Widget, NetlifyTsOptions } from "../types.js";

const isListItem = (value: Widget["type"]): value is Widget =>
  typeof value === "object" && "type" in value;

const includeField = ({ name, type }: Widget): boolean => {
  // The Markdown body is stored separately from the front matter.
  if (name !== "body") return true;
  if (typeof type === "string" || isListItem(type)) return false;
  return Array.isArray(type) || type.kind !== "relation";
};

export const buildDefinitions = (collections: Widget[], options: NetlifyTsOptions = {}) => {
  const { nameOf, optionsName } = createNaming(options);
  const definitions: Definition[] = [];
  const collectionNames = new Map<string, string>();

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
        const alias = optionsName(name);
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

  function unwrapList(widget: Widget, parent: string) {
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

    return { value: item.type, name, required, dimensions };
  }

  function buildProperty(widget: Widget, parent: string): Property {
    const { value, name, required, dimensions } = unwrapList(widget, parent);
    let type = buildValue(value, name);
    for (let i = 0; i < dimensions; i++) type = { kind: "array", item: type };
    return { name: widget.name, required, type };
  }

  for (const collection of collections) {
    const name = nameOf(collection);
    collectionNames.set(collection.name, name);
    definitions.push({ kind: "interface", name, properties: propertiesOf(collection.type, name) });
  }

  return { definitions, collectionNames };
};
