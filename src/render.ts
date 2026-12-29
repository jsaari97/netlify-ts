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

export const renderProperty = ({ name, required, type }: Property<ResolvedType>): string => {
  const key = /^[a-zA-Z_$][\w$]*$/.test(name) ? name : JSON.stringify(name);
  return `${key}${required ? "" : "?"}: ${renderType(type)};`;
};

export const renderDefinition = (definition: ResolvedDefinition): string => {
  if (definition.kind === "alias") {
    return `export type ${definition.name} = ${renderType(definition.type)};`;
  }

  const fields = definition.properties.map(renderProperty);
  const body = fields.length ? `\n  ${fields.join("\n  ")}\n` : "";
  return `export interface ${definition.name} {${body}}`;
};

export const render = (definitions: ResolvedDefinition[]): string =>
  `/* eslint-disable */\n${definitions.map(renderDefinition).join("\n\n")}\n`;
