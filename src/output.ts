import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { OUTPUT_FILENAME } from "./constants.js";

const isSameFile = (inputPath: string, outputPath: string): boolean => {
  // Compare file identities so links to the configuration file are protected too.
  const output = fs.statSync(outputPath, { bigint: true, throwIfNoEntry: false });
  if (!output) return false;

  const input = fs.statSync(inputPath, { bigint: true });
  return input.dev === output.dev && input.ino === output.ino;
};

const isDirectoryOutput = (outputPath: string, target: string): boolean => {
  if (!path.extname(target) || outputPath.endsWith("/") || outputPath.endsWith(path.sep)) {
    return true;
  }
  return fs.lstatSync(target, { throwIfNoEntry: false })?.isDirectory() ?? false;
};

export const outputFile = (outputPath: string, data: string, inputPath?: string): void => {
  const target = path.resolve(outputPath);
  const directory = isDirectoryOutput(outputPath, target);
  const file = directory ? path.join(target, OUTPUT_FILENAME) : target;

  fs.mkdirSync(path.dirname(file), { recursive: true });

  if (inputPath && isSameFile(inputPath, file)) {
    throw new Error("Cannot overwrite the input file. Specify a different output path.");
  }

  // Write beside the target and rename so an existing symlink is replaced
  // instead of followed, and readers never observe a partial file.
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${randomUUID()}.tmp`);

  try {
    fs.writeFileSync(temporary, data, { encoding: "utf8", flag: "wx" });
    fs.renameSync(temporary, file);
  } catch (error) {
    try {
      fs.unlinkSync(temporary);
    } catch {
      // The temporary file may not have been created or may already be renamed.
    }

    throw error;
  }
};
