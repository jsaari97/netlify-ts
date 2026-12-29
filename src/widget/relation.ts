import { wrapArrays } from "./array.js";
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

interface CachedResult {
  kind: "cached";
  type: Exclude<ResolvedType, { kind: "array" }>;
  arrayDepth: number;
}

interface PathFrame {
  cache: Map<string, CachedResult>;
  field: string;
  kind: "path";
  reference: string;
  keys: Iterator<string>;
  interfaceName: string;
  outerArrayDepth: number;
}

function createPathStack() {
  const paths: PathFrame[] = [];
  const active = new Set<string>();

  return {
    push(path: PathFrame) {
      if (active.has(path.reference)) {
        throw new Error(`Circular relation: ${[...active, path.reference].join(" -> ")}`);
      }
      active.add(path.reference);
      paths.push(path);
    },
    current() {
      return paths.at(-1);
    },
    pop() {
      const path = paths.pop();
      if (path) active.delete(path.reference);
    },
  };
}

function resolveTarget(
  { collection, file }: Relation,
  { collectionNames, fileNames }: RelationOptions,
) {
  if (file !== undefined) return fileNames?.get(collection)?.get(file);
  return collectionNames ? collectionNames.get(collection) : collection;
}

export const resolveRelations = (
  definitions: Definition[],
  options: RelationOptions = {},
): ResolvedDefinition[] => {
  const interfaces = buildInterfaceIndex(definitions);
  const resultsByInterface = new Map<string, Map<string, CachedResult>>();
  const { delimiter = DEFAULT_DELIMITER } = options;

  function parseRelation(
    relation: Relation,
    outerArrayDepth: number,
  ): PathFrame | CachedResult | Extract<TypeNode, { kind: "primitive" }> {
    const { collection, file, field } = relation;
    if (!collection || !field) {
      throw new Error(
        `Invalid relation reference "${collection}/${field}". Expected collection/field.`,
      );
    }
    if (field.includes("{{")) return { kind: "primitive", name: "string" };

    const target = resolveTarget(relation, options);
    if (target === undefined || !interfaces.has(target)) return { kind: "primitive", name: "any" };

    let cache = resultsByInterface.get(target);
    if (!cache) {
      cache = new Map();
      resultsByInterface.set(target, cache);
    }
    const cached = cache.get(field);
    if (cached) return cached;

    return {
      kind: "path",
      cache,
      field,
      reference: file === undefined ? `${collection}/${field}` : `${collection}/${file}/${field}`,
      keys: field.split(".").values(),
      interfaceName: target,
      outerArrayDepth,
    };
  }

  function resolveProperty(path: PathFrame, type: ResolvedType, key: string): TypeNode {
    const parent = type.kind === "reference" ? type.name : path.interfaceName;
    // Keep the flattened name for later keys even if this property is missing.
    path.interfaceName = `${parent}${delimiter}${key}`;
    const property = interfaces.get(parent)?.get(key);
    if (property) return property;
    return interfaces.has(path.interfaceName)
      ? { kind: "reference", name: path.interfaceName }
      : { kind: "primitive", name: "any" };
  }

  function resolveTypeNode(type: TypeNode): ResolvedType {
    let paths: ReturnType<typeof createPathStack> | undefined;
    let arrayDepth = 0;

    while (true) {
      while (type.kind === "array") {
        arrayDepth++;
        type = type.item;
      }

      if (type.kind === "relation") {
        const target = parseRelation(type, arrayDepth);
        if (target.kind === "primitive") {
          type = target;
        } else if (target.kind === "cached") {
          type = target.type;
          arrayDepth += target.arrayDepth;
        } else {
          paths ??= createPathStack();
          paths.push(target);
          arrayDepth = 0;
          type = { kind: "reference", name: target.interfaceName };
        }
      }

      const path = paths?.current();
      if (!paths || !path) return wrapArrays(type, arrayDepth);

      const key = path.keys.next();
      if (key.done) {
        // Cache only the target's dimensions. Each caller supplies its own outer arrays.
        path.cache.set(path.field, { kind: "cached", type, arrayDepth });
        paths.pop();
        arrayDepth += path.outerArrayDepth;
      } else if (key.value === "*") {
        arrayDepth = Math.max(0, arrayDepth - 1);
      } else {
        arrayDepth = 0;
        type = resolveProperty(path, type, key.value);
      }
    }
  }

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
