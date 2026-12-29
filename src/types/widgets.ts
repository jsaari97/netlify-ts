import type { PrimitiveName, Relation } from "./definitions.js";

export interface PrimitiveType {
  kind: "primitive";
  name: PrimitiveName;
}

export interface FieldsType {
  kind: "fields";
  fields: Widget[];
}

export interface SelectType {
  kind: "select";
  options: (string | number)[];
}

export interface TypedList {
  kind: "typedList";
  typeKey: string;
  variants: Widget[];
}

export type WidgetType = PrimitiveType | Relation | Widget | FieldsType | SelectType | TypedList;

export interface Widget {
  kind: "widget";
  name: string;
  required: boolean;
  multiple: boolean;
  label?: string;
  singularLabel?: string;
  type: WidgetType;
}
