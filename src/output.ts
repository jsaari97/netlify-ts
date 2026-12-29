import path from "node:path";
import fs from "node:fs";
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

const isSameFile = (inputPath: string, outputPath: string): boolean => {
  // Compare file identities so links to the configuration file are protected too.
  const output = fs.statSync(outputPath, { bigint: true, throwIfNoEntry: false });
  if (!output) return false;

  const input = fs.statSync(inputPath, { bigint: true });
  return input.dev === output.dev && input.ino === output.ino;
};

export const outputFile = (outputPath: string, data: string, inputPath?: string): void => {
  const target = path.resolve(outputPath);
  const file = path.extname(target) ? target : path.join(target, OUTPUT_FILENAME);
  fs.mkdirSync(path.dirname(file), { recursive: true });

  if (inputPath && isSameFile(inputPath, file)) {
    throw new Error("Cannot overwrite the input file. Specify a different output path.");
  }

  fs.writeFileSync(file, data, "utf8");
};
