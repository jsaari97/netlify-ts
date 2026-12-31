import type { WidgetType } from "./types/widgets.js";
import type { Collection, Widget } from "./types.js";
import type { LocalizationConfig } from "./types/config.js";

export type Localization = Required<LocalizationConfig>;

const LOCALIZATION_STRUCTURES = new Set(["multiple_files", "multiple_folders", "single_file"]);

function validateLocales(locales: unknown): asserts locales is string[] {
  if (
    !Array.isArray(locales) ||
    locales.length === 0 ||
    locales.some((locale) => typeof locale !== "string" || locale.length === 0)
  ) {
    throw new Error("Localization requires a nonempty list of locale names.");
  }
  if (new Set(locales).size !== locales.length) throw new Error("Duplicate locale name.");
}

function validateLocalization(
  config: Partial<LocalizationConfig>,
): asserts config is LocalizationConfig {
  const { locales, default_locale, structure } = config;
  validateLocales(locales);

  if (default_locale != null && !locales.includes(default_locale)) {
    throw new Error(`Default locale "${default_locale}" is not in the locale list.`);
  }

  if (structure !== undefined && !LOCALIZATION_STRUCTURES.has(structure)) {
    throw new Error(`Invalid localization structure "${structure}".`);
  }
}

function resolveLocalization(config: Partial<LocalizationConfig>): Localization {
  validateLocalization(config);
  return {
    locales: config.locales,
    default_locale: config.default_locale ?? config.locales[0],
    structure: config.structure ?? "multiple_folders",
  };
}

function validateFileStructure(collection: Collection, settings: Localization) {
  if (!Array.isArray(collection.files)) return;

  const hasInvalidFileOverride = collection.files.some((file) => {
    const config = file?.i18n;
    if (!config || typeof config !== "object") return false;
    return Boolean(config.structure) && config.structure !== "single_file";
  });

  const hasInvalidStructure = settings.structure !== "single_file" || hasInvalidFileOverride;
  if (hasInvalidStructure) {
    throw new Error("Localized file collections require single_file.");
  }
}

export function createLocalizationResolver(global?: LocalizationConfig) {
  const defaults = global ? resolveLocalization(global) : undefined;

  return (collection: Collection): Localization | undefined => {
    if (!collection?.i18n) return;

    // An object override selects its own default, even when it inherits the locale list.
    const overrides = collection.i18n === true ? undefined : collection.i18n;
    const settings =
      defaults && !overrides
        ? defaults
        : resolveLocalization({
            locales: defaults?.locales,
            structure: defaults?.structure,
            ...overrides,
          });

    validateFileStructure(collection, settings);
    return settings;
  };
}

function includeTranslatedField(
  { i18n }: Widget,
  copyDuplicates: boolean,
  inRow: boolean,
): boolean {
  // A new list row can contain values for all field modes.
  if (inRow) return true;
  if (i18n === "duplicate") return copyDuplicates;
  return i18n === true || i18n === "translate";
}

function translateField(field: Widget, copyDuplicates: boolean, inRow: boolean): Widget {
  const keepsOriginalType = !inRow && field.i18n === "duplicate";
  const type = keepsOriginalType
    ? field.type
    : translatedType(field.type, copyDuplicates, inRow || field.multiple);
  return { ...field, required: false, type };
}

// Resolve widget values first. Omitting a translation does not permit clearing a required value.
export function translatedType(
  type: WidgetType,
  copyDuplicates: boolean,
  inRow = false,
): WidgetType {
  switch (type.kind) {
    case "fields": {
      if (type.atomic) return type;

      const fields = type.fields
        .filter((field) => includeTranslatedField(field, copyDuplicates, inRow))
        .map((field) => translateField(field, copyDuplicates, inRow));

      return { ...type, fields, emptyTranslation: fields.length === 0 };
    }

    case "relation":
      return { ...type, translated: true };
    case "widget":
      return { ...type, type: translatedType(type.type, copyDuplicates, true) };

    case "typedList":
      return {
        ...type,
        variants: type.variants.map((variant) => ({
          ...variant,
          type: translatedType(variant.type, copyDuplicates, true),
        })),
      };

    default:
      return type;
  }
}
