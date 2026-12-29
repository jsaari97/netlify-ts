import { DEFAULT_DELIMITER } from "../constants.js";
import type {
  Definition,
  Relation,
  ResolvedDefinition,
  ResolvedType,
  TypeNode,
} from "../types/definitions.js";

interface RelationOptions {
  collectionNames?: ReadonlyMap<string, string>;
  delimiter?: string;
}

const elementType = (type: TypeNode): TypeNode => {
  while (type.kind === "array") type = type.item;
  return type;
};

export const resolveRelations = (
  definitions: Definition[],
  {
    collectionNames = new Map<string, string>(),
    delimiter = DEFAULT_DELIMITER,
  }: RelationOptions = {},
): ResolvedDefinition[] => {
  const interfaces = new Map<string, Map<string, TypeNode>>();
  for (const definition of definitions) {
    if (definition.kind === "interface") {
      const fields = definition.properties.map(({ name, type }) => [name, type] as const);
      interfaces.set(definition.name, new Map(fields));
    }
  }

  const resolveFieldPath = (collectionName: string, field: string): TypeNode => {
    let name = collectionName;
    let value: TypeNode = { kind: "primitive", name: "any" };
    const path = field.split(".");
    for (const [index, key] of path.entries()) {
      // A final wildcard returns the object. Earlier wildcards select list items.
      if (key === "*") {
        if (index === path.length - 1) return { kind: "reference", name };
        continue;
      }

      const property = interfaces.get(name)?.get(key);
      if (property) value = property;
      const item = elementType(value);
      if (item.kind === "relation") return value;
      name = property && item.kind === "reference" ? item.name : `${name}${delimiter}${key}`;
    }
    return value;
  };

  const lookup = ({ collection, field }: Relation): TypeNode => {
    if (!collection || !field) {
      throw new Error(
        `Invalid relation reference "${collection}/${field}". Expected collection/field.`,
      );
    }
    if (field.includes("{{")) return { kind: "primitive", name: "string" };

    const collectionName = collectionNames.get(collection) ?? collection;
    return resolveFieldPath(collectionName, field);
  };

  const resolveType = (type: TypeNode): ResolvedType => {
    const visited = new Set<string>();
    let dimensions = 0;
    while (type.kind === "array" || type.kind === "relation") {
      if (type.kind === "array") {
        dimensions++;
        type = type.item;
        continue;
      }

      const reference = `${type.collection}/${type.field}`;
      if (visited.has(reference)) {
        throw new Error(`Circular relation: ${[...visited, reference].join(" -> ")}`);
      }
      visited.add(reference);
      type = lookup(type);
    }

    let result: ResolvedType = type;
    for (let i = 0; i < dimensions; i++) result = { kind: "array", item: result };
    return result;
  };

  return definitions.map((definition) => {
    if (definition.kind === "alias") return { ...definition, type: resolveType(definition.type) };
    const properties = definition.properties.map((property) => ({
      ...property,
      type: resolveType(property.type),
    }));
    return { ...definition, properties };
  });
};
