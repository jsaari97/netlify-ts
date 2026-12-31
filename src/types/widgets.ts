import type { Field } from "./fields.js";
import type { Relation, ResolvedType } from "./definitions.js";

export interface FieldsType {
  atomic?: boolean;
  emptyTranslation?: boolean;
  kind: "fields";
  fields: Widget[];
}

export interface SelectType {
  kind: "select";
  nullable?: boolean;
  options: (string | number)[];
}

export interface TypedList {
  kind: "typedList";
  typeKey: string;
  variants: Widget[];
}

export type WidgetType =
  | Extract<ResolvedType, { kind: "primitive" | "union" }>
  | Relation
  | Widget
  | FieldsType
  | SelectType
  | TypedList;

export interface Widget {
  i18n?: Field["i18n"];
  kind: "widget";
  name: string;
  required: boolean;
  multiple: boolean;
  label?: string;
  singularLabel?: string;
  type: WidgetType;
}
