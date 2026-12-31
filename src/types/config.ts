import type { Collection } from "./fields.js";
import type { NetlifyMediaLibrary } from "./media-library.js";

export interface LocalizationConfig {
  structure?: "multiple_files" | "multiple_folders" | "single_file";
  locales: string[];
  default_locale?: string;
}

export interface NetlifyCMSConfig {
  i18n?: LocalizationConfig;
  collections: Collection[];
  media_library?: NetlifyMediaLibrary;
}
