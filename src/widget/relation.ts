import { DEFAULT_DELIMITER } from "../constants.js";
import type {
  Definition,
  ResolvedDefinition,
  ResolvedType,
  TypeNode,
} from "../types/definitions.js";

interface RelationOptions {
  collectionNames?: ReadonlyMap<string, string>;
  fileNames?: ReadonlyMap<string, ReadonlyMap<string, string>>;
  delimiter?: string;
}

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
  { collectionNames, fileNames, delimiter = DEFAULT_DELIMITER }: RelationOptions = {},
): ResolvedDefinition[] => {
  const interfaces = buildInterfaceIndex(definitions);

  const getInterfaceReferenceOrAny = (name: string): TypeNode =>
    interfaces.has(name) ? { kind: "reference", name } : { kind: "primitive", name: "any" };

  interface PathFrame {
    reference: string;
    keys: string[];
    index: number;
    name: string;
    outerDimensions: number;
  }

  const resolveTypeNode = (type: TypeNode): ResolvedType => {
    const visited = new Set<string>();
    const paths: PathFrame[] = [];
    let dimensions = 0;
    while (true) {
      if (type.kind === "array") {
        dimensions++;
        type = type.item;
        continue;
      }

      if (type.kind === "relation") {
        const { collection, file, field } = type;
        if (!collection || !field) {
          throw new Error(
            `Invalid relation reference "${collection}/${field}". Expected collection/field.`,
          );
        }
        if (field.includes("{{")) {
          type = { kind: "primitive", name: "string" };
          continue;
        }
        const target =
          file !== undefined
            ? fileNames?.get(collection)?.get(file)
            : collectionNames
              ? collectionNames.get(collection)
              : collection;
        if (target === undefined || !interfaces.has(target)) {
          type = { kind: "primitive", name: "any" };
          continue;
        }
        const reference =
          file === undefined ? `${collection}/${field}` : `${collection}/${file}/${field}`;
        if (visited.has(reference)) {
          throw new Error(`Circular relation: ${[...visited, reference].join(" -> ")}`);
        }
        visited.add(reference);
        // Resolve the target before continuing the enclosing field path.
        paths.push({
          reference,
          keys: field.split("."),
          index: 0,
          name: target,
          outerDimensions: dimensions,
        });
        dimensions = 0;
        type = { kind: "reference", name: target };
        continue;
      }

      const path = paths.at(-1);
      if (!path) break;
      if (path.index === path.keys.length) {
        paths.pop();
        visited.delete(path.reference);
        dimensions += path.outerDimensions;
        continue;
      }

      const key = path.keys[path.index++];
      if (key === "*") {
        if (dimensions > 0) dimensions--;
        continue;
      }
      dimensions = 0;
      if (type.kind === "reference") path.name = type.name;
      const property = interfaces.get(path.name)?.get(key);
      // Flattened paths can name an interface without an explicit property.
      path.name = `${path.name}${delimiter}${key}`;
      type = property ?? getInterfaceReferenceOrAny(path.name);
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
