import { unwrapArrays, wrapArrays } from "./array.js";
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

type ParsedRelation = PathFrame | CachedResult | Extract<TypeNode, { kind: "primitive" }>;

const EMPTY_STRING_LITERAL: ResolvedType = { kind: "literal", value: "" };

const primitiveAcceptsEmptyString = (type: ResolvedType): boolean =>
  type.kind === "primitive" && (type.name === "any" || type.name === "string");

function nonEmptyMembers(type: Extract<ResolvedType, { kind: "union" }>) {
  return type.members.filter(
    (member) =>
      !(member.kind === "primitive" && member.name === "null") &&
      !(member.kind === "literal" && member.value === ""),
  );
}

function unwrapSingleNonEmptyMember(type: ResolvedType): ResolvedType {
  if (type.kind !== "union") return type;
  const members = nonEmptyMembers(type);
  return members.length === 1 ? members[0] : type;
}

function callerValue(target: CachedResult, single: Relation["single"]): CachedResult {
  const { type, arrayDepth } = target;
  if (!single) return target;
  if (single === "required" && (arrayDepth > 0 || type.kind !== "union")) return target;
  if (arrayDepth === 0 && primitiveAcceptsEmptyString(type)) return target;

  const members =
    arrayDepth === 0 && type.kind === "union"
      ? nonEmptyMembers(type)
      : [wrapArrays(type, arrayDepth)];
  if (single === "optional") members.push(EMPTY_STRING_LITERAL);
  if (members.length !== 1) {
    return { kind: "cached", type: { kind: "union", members }, arrayDepth: 0 };
  }

  return { kind: "cached", ...unwrapArrays(members[0]) };
}

function wildcardItem(type: ResolvedType): ResolvedType {
  if (type.kind !== "union") return type;
  // A nullable selection stores the array inside its union.
  return type.members.find((member) => member.kind === "array")?.item ?? type;
}

interface PathFrame {
  single: Relation["single"];
  cache: Map<string, CachedResult>;
  field: string;
  kind: "path";
  cycleKey: string;
  reference: string;
  keys: Iterator<string>;
  interfaceName: string;
  outerArrayDepth: number;
}

function finishPath(path: PathFrame, type: CachedResult["type"], arrayDepth: number) {
  // Cache the target before applying the caller's empty value and outer arrays.
  const target: CachedResult = { kind: "cached", type, arrayDepth };
  path.cache.set(path.field, target);

  const caller = callerValue(target, path.single);
  return { type: caller.type, arrayDepth: caller.arrayDepth + path.outerArrayDepth };
}

function createPathStack() {
  const paths: PathFrame[] = [];
  const active = new Set<string>();

  return {
    push(path: PathFrame) {
      if (active.has(path.cycleKey)) {
        const chain = [...paths, path].map((frame) => frame.reference);
        throw new Error(`Circular relation: ${chain.join(" -> ")}`);
      }

      active.add(path.cycleKey);
      paths.push(path);
    },

    current() {
      return paths.at(-1);
    },

    pop() {
      const path = paths.pop();
      if (path) active.delete(path.cycleKey);
    },
  };
}

function resolveTargetName(
  { collection, file }: Relation,
  { collectionNames, fileNames }: RelationOptions,
): string | undefined {
  if (file !== undefined) return fileNames?.get(collection)?.get(file);
  return collectionNames ? collectionNames.get(collection) : collection;
}

function resolveTarget(relation: Relation, options: RelationOptions): string | undefined {
  const name = resolveTargetName(relation, options);
  if (name === undefined) return undefined;

  // Look up an entry interface before indexing the path or consulting the cache.
  const entries = options.localizedTargets?.get(name);
  if (!entries) return name;
  return relation.translated ? entries.translation : entries.default;
}

export const resolveRelations = (
  definitions: Definition[],
  options: RelationOptions = {},
): ResolvedDefinition[] => {
  const interfaces = buildInterfaceIndex(definitions);
  const resultsByInterface = new Map<string, Map<string, CachedResult>>();
  const { delimiter = DEFAULT_DELIMITER } = options;

  function cacheFor(target: string) {
    let cache = resultsByInterface.get(target);
    if (!cache) {
      cache = new Map();
      resultsByInterface.set(target, cache);
    }
    return cache;
  }

  function parseRelation(relation: Relation, outerArrayDepth: number): ParsedRelation {
    const { collection, file, field } = relation;
    if (!collection || !field) {
      throw new Error(
        `Invalid relation reference "${collection}/${field}". Expected collection/field.`,
      );
    }

    if (field.includes("{{")) return { kind: "primitive", name: "string" };

    const target = resolveTarget(relation, options);
    if (target === undefined || !interfaces.has(target)) return { kind: "primitive", name: "any" };

    const cache = cacheFor(target);
    const cached = cache.get(field);
    if (cached) return cached;

    return {
      kind: "path",
      single: relation.single,
      cache,
      field,
      cycleKey: JSON.stringify([target, field]),
      reference: file === undefined ? `${collection}/${field}` : `${collection}/${file}/${field}`,
      keys: field.split(".").values(),
      interfaceName: target,
      outerArrayDepth,
    };
  }

  function resolveProperty(path: PathFrame, type: ResolvedType, key: string): TypeNode {
    // A further path key can only refer to the populated object.
    type = unwrapSingleNonEmptyMember(type);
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
      if (type.kind === "array") {
        const item = unwrapArrays(type);
        type = item.type;
        arrayDepth += item.arrayDepth;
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
        paths.pop();
        ({ type, arrayDepth } = finishPath(path, type, arrayDepth));
        continue;
      }

      if (key.value === "*") {
        if (arrayDepth > 0) arrayDepth -= 1;
        else type = wildcardItem(type);
        continue;
      }

      arrayDepth = 0;
      type = resolveProperty(path, type, key.value);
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
