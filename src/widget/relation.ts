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
  localizedTargets?: ReadonlyMap<string, { default: string; translation: string }>;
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

function nonEmptyMembers(type: Extract<ResolvedType, { kind: "union" }>) {
  return type.members.filter(
    (member) =>
      !(member.kind === "primitive" && member.name === "null") &&
      !(member.kind === "literal" && member.value === ""),
  );
}

function callerValue(target: CachedResult, single: Relation["single"]): CachedResult {
  const { type, arrayDepth } = target;
  if (!single) return target;
  if (single === "required" && (arrayDepth || type.kind !== "union")) return target;
  if (!arrayDepth && type.kind === "primitive" && (type.name === "any" || type.name === "string"))
    return target;

  const members =
    !arrayDepth && type.kind === "union" ? nonEmptyMembers(type) : [wrapArrays(type, arrayDepth)];
  if (single === "optional") members.push({ kind: "literal", value: "" });
  if (members.length !== 1)
    return { kind: "cached", type: { kind: "union", members }, arrayDepth: 0 };

  let value = members[0];
  let depth = 0;
  while (value.kind === "array") {
    depth++;
    value = value.item;
  }
  return { kind: "cached", type: value, arrayDepth: depth };
}

interface PathFrame {
  single: Relation["single"];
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
  { collection, file, translated }: Relation,
  { collectionNames, fileNames, localizedTargets }: RelationOptions,
) {
  const name =
    file !== undefined
      ? fileNames?.get(collection)?.get(file)
      : collectionNames
        ? collectionNames.get(collection)
        : collection;
  if (name === undefined) return;
  // Look up an entry interface before indexing the path or consulting the cache.
  const entries = localizedTargets?.get(name);
  return entries ? (translated ? entries.translation : entries.default) : name;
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
      single: relation.single,
      cache,
      field,
      reference: file === undefined ? `${collection}/${field}` : `${collection}/${file}/${field}`,
      keys: field.split(".").values(),
      interfaceName: target,
      outerArrayDepth,
    };
  }

  function resolveProperty(path: PathFrame, type: ResolvedType, key: string): TypeNode {
    // A further path key can only refer to the populated object.
    if (type.kind === "union") {
      const members = nonEmptyMembers(type);
      if (members.length === 1) type = members[0];
    }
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
          const caller = callerValue(target, type.single);
          type = caller.type;
          arrayDepth += caller.arrayDepth;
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
        const target: CachedResult = { kind: "cached", type, arrayDepth };
        path.cache.set(path.field, target);
        paths.pop();
        const caller = callerValue(target, path.single);
        type = caller.type;
        arrayDepth = caller.arrayDepth + path.outerArrayDepth;
      } else if (key.value === "*") {
        if (arrayDepth) arrayDepth--;
        else if (type.kind === "union") {
          const selection = type.members.find((member) => member.kind === "array");
          if (selection) type = selection.item;
        }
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
