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
  fileNames?: ReadonlyMap<string, ReadonlyMap<string, string>>;
  delimiter?: string;
}

const getInnermostElementType = (type: TypeNode): TypeNode => {
  while (type.kind === "array") type = type.item;
  return type;
};

const buildInterfaceIndex = (definitions: Definition[]): Map<string, Map<string, TypeNode>> => {
  const interfaces = new Map<string, Map<string, TypeNode>>();
  for (const definition of definitions) {
    if (definition.kind === "interface") {
      const fields = definition.properties.map(({ name, type }) => [name, type] as const);
      interfaces.set(definition.name, new Map(fields));
    }
  }
  return interfaces;
};

export const resolveRelations = (
  definitions: Definition[],
  {
    collectionNames = new Map<string, string>(),
    fileNames,
    delimiter = DEFAULT_DELIMITER,
  }: RelationOptions = {},
): ResolvedDefinition[] => {
  const interfaces = buildInterfaceIndex(definitions);

  const getInterfaceReferenceOrAny = (name: string): TypeNode =>
    interfaces.has(name) ? { kind: "reference", name } : { kind: "primitive", name: "any" };

  const resolveFieldPath = (collectionName: string, field: string): TypeNode => {
    let name = collectionName;
    let value = getInterfaceReferenceOrAny(name);

    for (const key of field.split(".")) {
      if (key === "*") {
        // Select a list item or keep the current object.
        if (value.kind === "array") value = value.item;
        continue;
      }

      if (getInnermostElementType(value).kind === "relation") return value;

      const property = interfaces.get(name)?.get(key);
      if (!property) {
        // Flattened paths can name an interface without an explicit property.
        name = `${name}${delimiter}${key}`;
        value = getInterfaceReferenceOrAny(name);
        continue;
      }

      value = property;
      const item = getInnermostElementType(property);
      name = item.kind === "reference" ? item.name : `${name}${delimiter}${key}`;
    }
    return value;
  };

  const lookupRelation = ({ collection, file, field }: Relation): TypeNode => {
    if (!collection || !field) {
      throw new Error(
        `Invalid relation reference "${collection}/${field}". Expected collection/field.`,
      );
    }
    // Template relation values such as "{{slug}}" resolve to plain strings.
    if (field.includes("{{")) return { kind: "primitive", name: "string" };

    if (file !== undefined) {
      const target = fileNames?.get(collection)?.get(file);
      return target === undefined
        ? { kind: "primitive", name: "any" }
        : resolveFieldPath(target, field);
    }
    const collectionName = collectionNames.get(collection) ?? collection;
    return resolveFieldPath(collectionName, field);
  };

  const resolveTypeNode = (type: TypeNode): ResolvedType => {
    const visited = new Set<string>();
    let dimensions = 0;
    while (type.kind === "array" || type.kind === "relation") {
      if (type.kind === "array") {
        dimensions++;
        type = type.item;
        continue;
      }

      const reference =
        type.file === undefined
          ? `${type.collection}/${type.field}`
          : `${type.collection}/${type.file}/${type.field}`;
      if (visited.has(reference)) {
        throw new Error(`Circular relation: ${[...visited, reference].join(" -> ")}`);
      }
      visited.add(reference);
      type = lookupRelation(type);
    }

    let result: ResolvedType = type;
    for (let i = 0; i < dimensions; i++) result = { kind: "array", item: result };
    return result;
  };

  return definitions.map((definition) => {
    if (definition.kind === "alias") {
      return { ...definition, type: resolveTypeNode(definition.type) };
    }
    const properties = definition.properties.map((property) => ({
      ...property,
      type: resolveTypeNode(property.type),
    }));
    return { ...definition, properties };
  });
};
