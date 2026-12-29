import type { Field, Widget } from "../types.js";

interface ResolveOptions {
  externalMediaLibrary?: boolean;
}

const isMultiple = (field: Field, options: ResolveOptions): boolean => {
  switch (field.widget) {
    case "list":
      return true;
    case "select":
    case "relation":
      return Boolean(field.multiple);
    case "file":
    case "image":
      return Boolean(options.externalMediaLibrary && field.media_library?.config?.multiple);
    default:
      return false;
  }
};

export const resolveWidget =
  (options: ResolveOptions = {}) =>
  (field: Field): Widget => {
    return {
      name: field.name,
      required: field.required !== false,
      label: field.label,
      singularLabel: field.label_singular,
      multiple: isMultiple(field, options),
      type: resolveType(field, options),
    };
  };

export const resolveType = (field: Field, options: ResolveOptions = {}): Widget["type"] => {
  switch (field.widget) {
    case "string":
    case "text":
    case "image":
    case "date":
    case "datetime":
    case "color":
    case "markdown":
    case "map":
    case "file":
      return "string";
    case "number":
      return "number";
    case "boolean":
      return "boolean";
    case "code":
      if (field.output_code_only) {
        return "string";
      }

      const { code = "code", lang = "lang" } = field.keys || {};

      return [
        { name: code, required: true, multiple: false, type: "string" },
        { name: lang, required: true, multiple: false, type: "string" },
      ];
    case "list":
      if (field.field) {
        return resolveWidget(options)(field.field);
      }

      if (field.fields?.length) {
        return field.fields.map(resolveWidget(options));
      }

      if (field.types?.length) {
        const typeKey = field.typeKey || "type";
        for (const variant of field.types) {
          if (variant.fields.some((child) => child.name === typeKey)) {
            throw new Error(
              `Field "${field.name}.${variant.name}.${typeKey}" conflicts with the list type key. Rename the field or change typeKey.`,
            );
          }
        }
        return { kind: "typedList", typeKey, variants: field.types.map(resolveWidget(options)) };
      }

      return "string";
    case "select":
      if (!field.options.length) return "string";
      return {
        kind: "select",
        options: field.options.map((option) =>
          typeof option === "object" ? option.value : option,
        ),
      };
    case "object":
    case "root":
      return field.fields?.map(resolveWidget(options));
    case "relation":
      return { kind: "relation", collection: field.collection, field: field.value_field };
    case "hidden":
    default:
      return "any";
  }
};
