import type { WidgetType } from "./types/widgets.js";
import type { Collection, Widget } from "./types.js";
import type { LocalizationConfig } from "./types/config.js";

export type Localization = Required<LocalizationConfig>;

export function localizationSettings(
  config?: Partial<LocalizationConfig>,
): Localization | undefined {
  if (!config) return;
  const { locales, structure = "multiple_folders" } = config;
  if (
    !Array.isArray(locales) ||
    !locales.length ||
    locales.some((locale) => typeof locale !== "string" || !locale)
  ) {
    throw new Error("Localization requires a nonempty list of locale names.");
  }
  if (new Set(locales).size !== locales.length) throw new Error("Duplicate locale name.");
  const default_locale = config.default_locale ?? locales[0];
  if (!locales.includes(default_locale))
    throw new Error(`Default locale "${default_locale}" is not in the locale list.`);
  if (!["multiple_files", "multiple_folders", "single_file"].includes(structure))
    throw new Error(`Invalid localization structure "${structure}".`);
  return { locales, structure, default_locale };
}

export function collectionLocalization(collection: Collection, global?: LocalizationConfig) {
  if (!collection?.i18n) return;
  const overrides = collection.i18n === true ? {} : collection.i18n;
  const settings = localizationSettings({ ...global, ...overrides });
  if (Array.isArray(collection.files)) {
    const invalidFile = collection.files.some((file) => {
      const config = file?.i18n;
      return (
        config &&
        typeof config === "object" &&
        config.structure &&
        config.structure !== "single_file"
      );
    });
    if (settings?.structure !== "single_file" || invalidFile)
      throw new Error("Localized file collections require single_file.");
  }
  return settings;
}

// Resolve widget values first. Omitting a translation does not permit clearing a required value.
export function translatedEntry(entry: Widget, copyDuplicates: boolean): Widget {
  if (entry.type.kind !== "fields") throw new Error("Expected an object for a localized entry.");
  function translate(type: WidgetType, inRow: boolean): WidgetType {
    switch (type.kind) {
      case "fields": {
        if (type.atomic) return type;
        const fields = type.fields
          .filter(
            ({ i18n }) =>
              inRow ||
              i18n === true ||
              i18n === "translate" ||
              (copyDuplicates && i18n === "duplicate"),
          )
          .map((field) => ({
            ...field,
            required: false,
            type:
              !inRow && field.i18n === "duplicate"
                ? field.type
                : translate(field.type, inRow || field.multiple),
          }));
        return { ...type, fields };
      }
      case "relation":
        return { ...type, translated: true };
      case "widget":
        return { ...type, type: translate(type.type, true) };
      case "typedList":
        return {
          ...type,
          variants: type.variants.map((variant) => ({
            ...variant,
            type: translate(variant.type, true),
          })),
        };
      default:
        return type;
    }
  }
  return { ...entry, type: translate(entry.type, false) };
}
