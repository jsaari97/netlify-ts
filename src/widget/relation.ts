import { DEFAULT_DELIMITER } from "../constants.js";
import { propertyKey } from "./transform.js";

export const resolveRelations =
  ({ collectionNames = new Map<string, string>(), delimiter = DEFAULT_DELIMITER } = {}) =>
  (type: string, _i: number, typeArray: string[]): string => {
    // Match quoted strings first so their contents cannot become relation references.
    const token = /"(?:[^"\\]|\\.)*"|~.*?(?=;|\[)/g;
    return type.replace(token, (match) => {
      if (match.startsWith('"')) {
        return match;
      }

      const visited = new Set<string>();
      const resolveType = (relationType: string) => {
        const reference = relationType.slice(1);
        if (visited.has(reference)) {
          throw new Error(`Circular relation: ${[...visited, reference].join(" -> ")}`);
        }
        visited.add(reference);

        const [, collectionName, fieldPath] = relationType.match(/^~(.*)\/(.*)/) ?? [];

        // if string template
        if (fieldPath.includes("{{")) {
          return "string";
        }

        const fieldSlugs = fieldPath
          .split(".")
          .filter((s, i, a) => !(s === "*" && i !== a.length - 1));

        const walker = (collection: string, defaultValue: string): string => {
          const targetCollection = typeArray.find((t) => t.startsWith(`interface ${collection} `));

          const slug = fieldSlugs[0];

          const key = propertyKey(slug).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const fieldRegex = new RegExp(`\\s${key}\\??:\\s(.*?);`);
          const fieldType = targetCollection?.match(fieldRegex)?.[1];
          const relationType = fieldType ?? defaultValue;

          if (relationType.startsWith("~")) {
            const reference = relationType.replace(/(?:\[\])+$/, "");
            return resolveType(reference) + relationType.slice(reference.length);
          }

          if (fieldSlugs.length === 1) {
            if (slug.match(/\*$/)) {
              return collection;
            }

            return relationType;
          }

          fieldSlugs.shift();
          const nested = fieldType?.replace(/(\[\])+$/, "") ?? `${collection}${delimiter}${slug}`;
          return walker(nested, relationType);
        };

        return walker(collectionNames.get(collectionName) ?? collectionName, "any");
      };

      return resolveType(match);
    });
  };
