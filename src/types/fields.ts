import type { LocalizationConfig } from "./config.js";
import type { MediaLibraryConfig } from "./media-library.js";

interface NamedField {
  name: string;
  required?: boolean;
  label?: string;
  label_singular?: string;
}

interface BaseField extends NamedField {
  i18n?: boolean | "translate" | "duplicate" | "none";
}

interface MediaLibraryField {
  media_library?: {
    config?: MediaLibraryConfig;
  };
}

interface CommonField extends BaseField {
  widget?:
    | "string"
    | "richtext"
    | "uuid"
    | "text"
    | "markdown"
    | "map"
    | "date"
    | "datetime"
    | "color";
}

interface HiddenField extends BaseField {
  widget: "hidden";
  default?: unknown;
}

interface BooleanField extends BaseField {
  widget: "boolean";
}

interface CodeField extends BaseField {
  widget: "code";
  output_code_only?: boolean;
  keys?: {
    code?: string;
    lang?: string;
  };
}

interface ListField extends BaseField {
  widget: "list";
  fields?: Field[];
  field?: Field;
  types?: ObjectField[];
  typeKey?: string;
}

interface NumberField extends BaseField {
  widget: "number";
  default?: number | string;
  value_type?: "int" | "float";
}

interface MediaField extends BaseField, MediaLibraryField {
  allow_multiple?: boolean;
}

interface ImageField extends MediaField {
  widget: "image";
}

interface FileField extends MediaField {
  widget: "file";
}

interface SelectField extends BaseField {
  widget: "select";
  multiple?: boolean;
  options: (string | number | { label: string; value: string | number })[];
}

interface ObjectField extends BaseField {
  widget: "object";
  fields: Field[];
}

type RelationField = BaseField & {
  widget: "relation";
  multiple?: boolean;
  collection: string;
  file?: string;
  search_fields?: string[];
  searchFields?: string[];
} & ({ value_field: string; valueField?: string } | { value_field?: string; valueField: string });

interface RootField extends BaseField {
  widget: "root";
  fields: Field[];
}

export type Field =
  | CommonField
  | HiddenField
  | BooleanField
  | ListField
  | NumberField
  | ImageField
  | FileField
  | CodeField
  | SelectField
  | ObjectField
  | RelationField
  | RootField;

interface CollectionBase extends NamedField {
  i18n?: boolean | Partial<LocalizationConfig>;
  format?: string;
  extension?: string;
  /** Normalization adds widget: "root". Accepted for backwards compatibility. */
  widget?: "root";
}

interface FileEntry extends NamedField {
  i18n?: boolean | Partial<LocalizationConfig>;
  file?: string;
  /** Normalization adds widget: "root". */
  widget?: "root";
  fields: Field[];
}

interface FolderCollection extends CollectionBase {
  fields: Field[];
  files?: never;
}

interface FileCollection extends CollectionBase {
  files: FileEntry[];
  /** Files take precedence when both are provided, matching runtime behavior. */
  fields?: Field[];
}

export type Collection = FolderCollection | FileCollection;
