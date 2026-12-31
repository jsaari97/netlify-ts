import type { Collection } from "./types.js";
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
