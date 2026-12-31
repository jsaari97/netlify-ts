import type { PrimitiveName, ResolvedType } from "../types/definitions.js";
import type { Field } from "../types.js";
import type { Widget, WidgetType } from "../types/widgets.js";
import { resolveMedia, type MediaLibrarySettings } from "../media-library.js";

const primitive = (name: PrimitiveName): WidgetType => ({ kind: "primitive", name });

const stringWidget = (name: string, required = true): Widget => ({
  kind: "widget",
  name,
  required,
  multiple: false,
  type: primitive("string"),
});

function isMultipleWidget(field: Field): boolean {
  if (field.widget === "list") return true;
  const supportsMultiple = field.widget === "select" || field.widget === "relation";
  return supportsMultiple && Boolean(field.multiple);
}

function relationSingle(
  field: Extract<Field, { widget: "relation" }>,
): "required" | "optional" | undefined {
  if (field.multiple) return undefined;
  return field.required === false ? "optional" : "required";
}

export const resolveWidget =
  (options: MediaLibrarySettings = {}) =>
  (field: Field): Widget => {
    const common = {
      kind: "widget" as const,
      name: field.name,
      i18n: field.i18n,
      required: field.widget !== "hidden" && field.required !== false,
      label: field.label,
      singularLabel: field.label_singular,
    };

    if (field.widget === "image" || field.widget === "file") {
      return { ...common, ...resolveMedia(field, options) };
    }

    return { ...common, multiple: isMultipleWidget(field), type: resolveType(field, options) };
  };

export const resolveType = (field: Field, options: MediaLibrarySettings = {}): WidgetType => {
  switch (field.widget) {
    case undefined:
    case "richtext":
    case "uuid":
    case "string":
    case "text":
    case "image":
    case "date":
    case "datetime":
    case "color":
    case "markdown":
    case "map":
    case "file":
      return primitive("string");

    case "number":
      return resolveNumberType(field);
    case "boolean":
      return primitive("boolean");
    case "code":
      return resolveCodeType(field);

    case "list":
      return resolveListType(field, options);
    case "select":
      return resolveSelectType(field);

    case "object":
    case "root":
      return { kind: "fields", fields: field.fields.map(resolveWidget(options)) };

    case "relation":
      return {
        kind: "relation",
        single: relationSingle(field),
        collection: field.collection,
        file: field.file,
        // The input type requires one key. The relation resolver validates YAML paths.
        field: (field.value_field ?? field.valueField)!,
      };

    case "hidden":
    default:
      // Unknown widgets in YAML resolve to any by default.
      return primitive("any");
  }
};

type CodeField = Extract<Field, { widget: "code" }>;
type ListField = Extract<Field, { widget: "list" }>;
type SelectField = Extract<Field, { widget: "select" }>;

function resolveNumberType(field: Extract<Field, { widget: "number" }>): WidgetType {
  const number = { kind: "primitive", name: "number" } as const;
  const members: ResolvedType[] = [number];
  if (typeof field.default === "string") members.push({ kind: "literal", value: field.default });
  if (field.required === false && field.default !== "")
    members.push({ kind: "literal", value: "" });
  return members.length === 1 ? number : { kind: "union", members };
}

function resolveCodeType(field: CodeField): WidgetType {
  if (field.output_code_only) return primitive("string");

  const { code = "code", lang = "lang" } = field.keys ?? {};
  return { kind: "fields", atomic: true, fields: [stringWidget(code), stringWidget(lang, false)] };
}

function resolveListType(field: ListField, options: MediaLibrarySettings): WidgetType {
  const resolveChild = resolveWidget(options);
  if (field.field) return resolveChild(field.field);
  if (field.fields?.length) {
    return { kind: "fields", fields: field.fields.map(resolveChild) };
  }
  if (!field.types?.length) return primitive("string");

  const typeKey = field.typeKey || "type";
  for (const variant of field.types) {
    if (variant.fields.some((child) => child.name === typeKey)) {
      throw new Error(
        `Field "${field.name}.${variant.name}.${typeKey}" conflicts with the list type key. Rename the field or change typeKey.`,
      );
    }
  }
  return { kind: "typedList", typeKey, variants: field.types.map(resolveChild) };
}

function selectOptionValue(
  option: SelectField["options"][number],
  fieldName: string,
  index: number,
): string | number {
  const value = typeof option === "object" ? option?.value : option;
  if (typeof value === "string" || Number.isFinite(value)) return value;

  throw new Error(
    `Select field "${fieldName}" requires a string or finite number at options[${index}].`,
  );
}

function resolveSelectType(field: SelectField): WidgetType {
  const options = field.options.map((option, index) =>
    selectOptionValue(option, field.name, index),
  );
  return { kind: "select", options, nullable: field.required === false || undefined };
}
