type WidgetType = string | Widget | Widget[] | (string | number)[] | [[string, ...Widget[]]];

export interface Widget {
  name: string;
  required: boolean;
  multiple: boolean;
  label?: string;
  singularLabel?: string;
  type: WidgetType;
}
