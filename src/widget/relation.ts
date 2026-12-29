import { DEFAULT_DELIMITER } from "../constants.js";
import { propertyKey } from "./transform.js";

interface RelationOptions {
  collectionNames?: ReadonlyMap<string, string>;
  delimiter?: string;
}

const arraySuffix = /(?:\[\])+$/;
// Skip quoted strings, including escaped quotes, when reading relation markers.
const token = /"(?:[^"\\]|\\.)*"|~.*?(?=;|\[)/g;

const fieldType = (declaration: string, field: string) => {
  const key = propertyKey(field).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\s${key}\\??:\\s(.*?);`).exec(declaration)?.[1];
};

export const resolveRelations = (
  declarations: string[],
  { collectionNames = new Map(), delimiter = DEFAULT_DELIMITER }: RelationOptions = {},
): string[] => {
  const interfaces = new Map<string, string>();
  for (const declaration of declarations) {
    const name = /^interface (\S+)/.exec(declaration)?.[1];
    if (name) interfaces.set(name, declaration);
  }

  const lookup = (reference: string): string => {
    const separator = reference.indexOf("/");
    if (separator <= 0 || separator === reference.length - 1) {
      throw new Error(`Invalid relation reference "${reference}". Expected collection/field.`);
    }

    const collection = reference.slice(0, separator);
    const path = reference.slice(separator + 1);
    if (path.includes("{{")) return "string";

    let name = collectionNames.get(collection) ?? collection;
    let value = "any";
    const fields = path.split(".");
    for (const [index, field] of fields.entries()) {
      // An intermediate wildcard selects list items. A final wildcard returns the object.
      if (field === "*") {
        if (index === fields.length - 1) return name;
        continue;
      }

      const type = fieldType(interfaces.get(name) ?? "", field);
      if (type?.startsWith("~")) return type;
      value = type ?? value;
      name = type?.replace(arraySuffix, "") ?? `${name}${delimiter}${field}`;
    }
    return value;
  };

  const resolve = (value: string): string => {
    if (value.startsWith('"')) return value;

    const visited = new Set<string>();
    let suffix = "";
    while (value.startsWith("~")) {
      const dimensions = value.match(arraySuffix)?.[0] ?? "";
      const reference = value.slice(1, value.length - dimensions.length);
      if (visited.has(reference)) {
        throw new Error(`Circular relation: ${[...visited, reference].join(" -> ")}`);
      }
      visited.add(reference);
      suffix += dimensions;
      value = lookup(reference);
    }
    return value + suffix;
  };

  return declarations.map((declaration) => declaration.replace(token, resolve));
};
