import { translatedType, type Localization } from "../localization.js";
import { wrapArrays } from "./array.js";
import type { SelectType, TypedList, Widget, WidgetType } from "../types/widgets.js";
import { createNaming, type GeneratedName } from "./naming.js";
import type {
  Reference,
  ResolvedType,
  Definition,
  InterfaceDefinition,
  Property,
  TypeNode,
} from "../types/definitions.js";
import type { NetlifyTsOptions } from "../types.js";

const isNestedWidget = (value: WidgetType): value is Widget => value.kind === "widget";

type RootWidget = Widget & {
  fileCollection?: string;
  localization?: Localization;
  copyDuplicates?: boolean;
};

type NameOf = ReturnType<typeof createNaming>["nameOf"];

interface RootEntry {
  root: RootWidget;
  name: GeneratedName;
}

function resolveRootNames(collections: RootWidget[], nameOf: NameOf) {
  const collectionNames = new Map<string, string>();
  const fileNames = new Map<string, Map<string, string>>();

  const roots: RootEntry[] = collections.map((root) => ({ root, name: nameOf(root) }));
  const generatedCounts = new Map<string, number>();
  const sourceCounts = new Map<string, number>();

  for (const { root, name } of roots) {
    generatedCounts.set(name.value, (generatedCounts.get(name.value) ?? 0) + 1);
    sourceCounts.set(root.name, (sourceCounts.get(root.name) ?? 0) + 1);
  }

  const registerFileRoot = (entry: RootEntry, parent: string): void => {
    // Qualify file interfaces only when their generated names collide.
    if ((generatedCounts.get(entry.name.value) ?? 0) > 1) {
      entry.name = nameOf(entry.root, nameOf({ name: parent }));
    }

    const files = fileNames.get(parent) ?? new Map<string, string>();
    files.set(entry.root.name, entry.name.value);
    fileNames.set(parent, files);
  };

  for (const entry of roots) {
    const parent = entry.root.fileCollection;
    if (parent !== undefined) registerFileRoot(entry, parent);

    // Preserve direct lookup by the original name for unambiguous roots.
    if (parent === undefined || sourceCounts.get(entry.root.name) === 1) {
      collectionNames.set(entry.root.name, entry.name.value);
    }
  }

  return { roots, collectionNames, fileNames };
}

export const buildDefinitions = (collections: RootWidget[], options: NetlifyTsOptions = {}) => {
  const { nameOf, optionsName } = createNaming(options);
  const definitions: Definition[] = [];

  function buildProperties(value: WidgetType, parent: GeneratedName): Property[] {
    if (value.kind !== "fields") throw new Error(`Expected an object for "${parent.value}".`);

    return value.fields.map((field) => buildProperty(field, parent));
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
        properties: [discriminator, ...buildProperties(variant.type, name)],
      };
    });

    // Emit nested definitions before the variant interfaces, in configuration order.
    definitions.push(...interfaces);
    return { kind: "union", members: interfaces.map(({ name }) => ({ kind: "reference", name })) };
  }

  function buildSelection(value: SelectType, name: GeneratedName): ResolvedType {
    if (!value.options.length) return { kind: "primitive", name: "string" };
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

  function buildTypeNode(
    value: Exclude<WidgetType, Widget | SelectType>,
    name: GeneratedName,
  ): TypeNode {
    switch (value.kind) {
      case "fields":
        return addInterface(value, name);
      case "primitive":
      case "union":
      case "relation":
        return value;
      case "typedList":
        return buildVariants(name, value);
    }
  }

  function resolveListDimensions(widget: Widget, parent: GeneratedName) {
    let item = widget;
    let name = nameOf(item, parent);
    let required = item.required;
    let dimensions = 0;

    // A single-field list uses the outer property name and the innermost item type.
    while (isNestedWidget(item.type)) {
      if (item.multiple) dimensions++;
      item = item.type;
      name = nameOf(item, name);

      // A single-field list has only one property to carry optionality.
      required &&= item.required;
    }

    return { value: item.type, name, required, dimensions, multiple: item.multiple };
  }

  function buildValueType(
    value: Exclude<WidgetType, Widget>,
    name: GeneratedName,
    multiple: boolean,
  ): TypeNode {
    if (value.kind !== "select") {
      return wrapArrays(buildTypeNode(value, name), Number(multiple));
    }

    const selection = wrapArrays(buildSelection(value, name), Number(multiple));
    if (!value.nullable) return selection;
    return { kind: "union", members: [selection, { kind: "primitive", name: "null" }] };
  }

  function buildProperty(widget: Widget, parent: GeneratedName): Property {
    const { value, name, required, dimensions, multiple } = resolveListDimensions(widget, parent);
    const type = wrapArrays(buildValueType(value, name, multiple), dimensions);
    return { name: widget.name, required, type };
  }

  const { roots, collectionNames, fileNames } = resolveRootNames(collections, nameOf);
  const localizedTargets = new Map<string, { default: string; translation: string }>();

  function addInterface(value: WidgetType, name: GeneratedName): Reference {
    definitions.push({
      kind: "interface",
      name: name.value,
      properties: buildProperties(value, name),
      emptyTranslation: value.kind === "fields" && value.emptyTranslation,
    });

    return { kind: "reference", name: name.value };
  }

  function addLocalizedEntry(root: RootWidget, name: GeneratedName, settings: Localization) {
    const original = addInterface(root.type, nameOf({ name: "default" }, name));
    const translation = addInterface(
      translatedType(root.type, root.copyDuplicates ?? true),
      nameOf({ name: "translation" }, name),
    );
    localizedTargets.set(name.value, { default: original.name, translation: translation.name });

    const { structure, locales, default_locale } = settings;
    if (structure === "single_file") {
      definitions.push({
        kind: "interface",
        name: name.value,
        properties: locales.map((locale) => ({
          name: locale,
          required: true,
          type: locale === default_locale ? original : translation,
        })),
      });
      return;
    }

    definitions.push({
      kind: "alias",
      name: name.value,
      type: { kind: "union", members: [original, translation] },
    });
  }

  for (const { root, name } of roots) {
    if (root.localization) addLocalizedEntry(root, name, root.localization);
    else addInterface(root.type, name);
  }

  return { definitions, collectionNames, fileNames, localizedTargets };
};
