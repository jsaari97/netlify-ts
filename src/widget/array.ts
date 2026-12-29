import type { ResolvedType, TypeNode } from "../types/definitions.js";

export function wrapArrays(type: ResolvedType, depth: number): ResolvedType;
export function wrapArrays(type: TypeNode, depth: number): TypeNode;
export function wrapArrays(type: TypeNode, depth: number): TypeNode {
  for (let i = 0; i < depth; i++) type = { kind: "array", item: type };
  return type;
}
