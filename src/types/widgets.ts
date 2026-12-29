import type { PrimitiveName, Relation } from "./definitions.js";

type WidgetType =
  | PrimitiveName
  | Relation
  | Widget
  | Widget[]
  | (string | number)[]
  | [[string, ...Widget[]]];

export interface Widget {
  name: string;
  required: boolean;
  multiple: boolean;
  label?: string;
  singularLabel?: string;
  type: WidgetType;
}
