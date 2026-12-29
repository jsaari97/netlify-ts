import type { TypedList, Widget, WidgetType } from "../types/widgets.js";
import { createNaming, type GeneratedName } from "./naming.js";
import type { Definition, InterfaceDefinition, Property, TypeNode } from "../types/definitions.js";
import type { NetlifyTsOptions } from "../types.js";

const isNestedWidget = (value: WidgetType): value is Widget => value.kind === "widget";

const includeField = ({ name, type }: Widget): boolean => {
  // The Markdown body is stored separately from the front matter.
  if (name !== "body") return true;
  switch (type.kind) {
    case "primitive":
    case "widget":
    case "relation":
      return false;
    case "fields":
    case "select":
    case "typedList":
      return true;
  }
};

export const buildDefinitions = (collections: Widget[], options: NetlifyTsOptions = {}) => {
  const { nameOf, optionsName } = createNaming(options);
  const definitions: Definition[] = [];
  const collectionNames = new Map<string, string>();

  function propertiesOf(value: WidgetType, parent: GeneratedName): Property[] {
    if (value.kind !== "fields") throw new Error(`Expected an object for "${parent.value}".`);
    return value.fields.filter(includeField).map((field) => buildProperty(field, parent));
  }

  function buildVariants(parent: GeneratedName, { typeKey, variants }: TypedList): TypeNode {
    const interfaces = variants.map((variant): InterfaceDefinition => {
      const name = nameOf(variant, parent);
      const discriminator: Property = {
        name: typeKey,
        required: true,
        type: { kind: "literal", value: variant.name },
      };
      return {
        kind: "interface",
        name: name.value,
        properties: [discriminator, ...propertiesOf(variant.type, name)],
      };
    });

    // Emit nested definitions before the variant interfaces, in configuration order.
    definitions.push(...interfaces);
    return { kind: "union", members: interfaces.map(({ name }) => ({ kind: "reference", name })) };
  }

  function buildValue(value: Exclude<WidgetType, Widget>, name: GeneratedName): TypeNode {
    switch (value.kind) {
      case "primitive":
        return { kind: "primitive", name: value.name };
      case "fields":
        definitions.push({
          kind: "interface",
          name: name.value,
          properties: propertiesOf(value, name),
        });
        return { kind: "reference", name: name.value };
      case "relation":
        return value;
      case "typedList":
        return buildVariants(name, value);
      case "select": {
        const alias = optionsName(name);
        definitions.push({
          kind: "alias",
          name: alias.value,
          type: {
            kind: "union",
            members: value.options.map((option) => ({ kind: "literal", value: option })),
          },
        });
        return { kind: "reference", name: alias.value };
      }
    }
  }

  function unwrapList(widget: Widget, parent: GeneratedName) {
    let item = widget;
    let name = nameOf(item, parent);
    let required = item.required;
    let dimensions = Number(item.multiple);

    // A single-field list uses the outer property name and the innermost item type.
    while (isNestedWidget(item.type)) {
      item = item.type;
      name = nameOf(item, name);
      required &&= item.required;
      if (item.multiple) dimensions++;
    }

    return { value: item.type, name, required, dimensions };
  }

  function buildProperty(widget: Widget, parent: GeneratedName): Property {
    const { value, name, required, dimensions } = unwrapList(widget, parent);
    let type = buildValue(value, name);
    for (let i = 0; i < dimensions; i++) type = { kind: "array", item: type };
    return { name: widget.name, required, type };
  }

  for (const collection of collections) {
    const name = nameOf(collection);
    collectionNames.set(collection.name, name.value);
    definitions.push({
      kind: "interface",
      name: name.value,
      properties: propertiesOf(collection.type, name),
    });
  }

  return { definitions, collectionNames };
};
