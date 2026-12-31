import type { ResolvedType, TypeNode } from "../types/definitions.js";

export function wrapArrays(type: ResolvedType, depth: number): ResolvedType;
export function wrapArrays(type: TypeNode, depth: number): TypeNode;
export function wrapArrays(type: TypeNode, depth: number): TypeNode {
  for (let i = 0; i < depth; i++) type = { kind: "array", item: type };

  return type;
}

type ArrayParts<T> = { type: Exclude<T, { kind: "array" }>; arrayDepth: number };

export function unwrapArrays(type: ResolvedType): ArrayParts<ResolvedType>;
export function unwrapArrays(type: TypeNode): ArrayParts<TypeNode>;
export function unwrapArrays(type: TypeNode): ArrayParts<TypeNode> {
  let arrayDepth = 0;

  while (type.kind === "array") {
    arrayDepth++;
    type = type.item;
  }

  return { type, arrayDepth };
}
