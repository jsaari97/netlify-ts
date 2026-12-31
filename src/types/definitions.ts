export type PrimitiveName = "string" | "number" | "boolean" | "any" | "null";

export interface Relation {
  kind: "relation";
  translated?: boolean;
  single?: "required" | "optional";
  collection: string;
  file?: string;
  field: string;
}

export type Reference = { kind: "reference"; name: string };
export type Literal = { kind: "literal"; value: string | number };

// Union members are already resolved. Relations can target the entire union.
type ValueType =
  | { kind: "primitive"; name: PrimitiveName }
  | Reference
  | Literal
  | { kind: "union"; members: ResolvedType[] };

export type TypeNode = ValueType | Relation | { kind: "array"; item: TypeNode };
export type ResolvedType = ValueType | { kind: "array"; item: ResolvedType };

export interface Property<T extends TypeNode = TypeNode> {
  name: string;
  required: boolean;
  type: T;
}

export interface InterfaceDefinition<T extends TypeNode = TypeNode> {
  kind: "interface";
  emptyTranslation?: boolean;
  name: string;
  properties: Property<T>[];
}

export type Definition<T extends TypeNode = TypeNode> =
  | InterfaceDefinition<T>
  | { kind: "alias"; name: string; type: T };

export type ResolvedDefinition = Definition<ResolvedType>;
