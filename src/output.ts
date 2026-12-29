import path from "path";
import fs from "fs";
import { OUTPUT_FILENAME } from "./constants.js";

const spacing = "  ";

export const formatType = (type: string): string => {
  // Skip quoted keys and values when formatting interface separators.
  return type.replace(/"(?:[^"\\]|\\.)*"|; }$|[{;] /g, (token) => {
    if (token.startsWith('"')) return token;
    if (token === "; }") return ";\n}";
    return `${token[0]}\n${spacing}`;
  });
};

export const appendExport = (type: string): string => `export ${type}`;

export const outputFile = (outputPath: string, data: string): void => {
  let fullPath = path.resolve(outputPath);

  if (!path.extname(fullPath)) {
    fullPath = path.join(fullPath, OUTPUT_FILENAME);
  }

  if (path.dirname(fullPath) !== process.cwd()) {
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  }

  fs.writeFileSync(fullPath, data, "utf8");
};
