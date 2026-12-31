import type { Property, ResolvedDefinition, ResolvedType } from "./types/definitions.js";

export const renderType = (type: ResolvedType): string => {
  switch (type.kind) {
    case "primitive":
    case "reference":
      return type.name;

    case "literal":
      return typeof type.value === "number" ? String(type.value) : JSON.stringify(type.value);

    case "union":
      return type.members.map(renderType).join(" | ");

    case "array": {
      const item = renderType(type.item);
      return type.item.kind === "union" ? `(${item})[]` : `${item}[]`;
    }
  }
};

const renderPropertyKey = (name: string): string =>
  /^[a-zA-Z_$][\w$]*$/.test(name) ? name : JSON.stringify(name);

export const renderProperty = ({ name, required, type }: Property<ResolvedType>): string => {
  return `${renderPropertyKey(name)}${required ? "" : "?"}: ${renderType(type)};`;
};

export const renderDefinition = (definition: ResolvedDefinition): string => {
  if (definition.kind === "alias") {
    return `export type ${definition.name} = ${renderType(definition.type)};`;
  }

  // An empty TypeScript interface also accepts primitives and default-only fields.
  const fields = definition.emptyTranslation
    ? ["[key: string]: never;"]
    : definition.properties.map(renderProperty);
  const body = fields.length ? `\n  ${fields.join("\n  ")}\n` : "";

  return `export interface ${definition.name} {${body}}`;
};

export const render = (definitions: ResolvedDefinition[]): string =>
  `/* eslint-disable */\n${definitions.map(renderDefinition).join("\n\n")}\n`;
