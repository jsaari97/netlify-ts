import type { PrimitiveName, Relation } from "./definitions.js";

export interface TypedList {
  kind: "typedList";
  typeKey: string;
  variants: Widget[];
}

type WidgetType =
  | PrimitiveName
  | Relation
  | Widget
  | Widget[]
  | { kind: "select"; options: (string | number)[] }
  | TypedList;

export interface Widget {
  name: string;
  required: boolean;
  multiple: boolean;
  label?: string;
  singularLabel?: string;
  type: WidgetType;
}
