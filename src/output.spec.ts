import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { outputFile } from "./output.js";
import path from "node:path";
import fs from "node:fs";
import { OUTPUT_FILENAME } from "./constants.js";

beforeEach(() => {
  vi.spyOn(fs, "writeFileSync").mockImplementation(() => undefined);
  vi.spyOn(fs, "mkdirSync").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("File outputting", () => {
  it("writes to the specified absolute file path", () => {
    const file = path.resolve("generated", "types.ts");
    outputFile(file, "dummy data");

    expect(fs.writeFileSync).toHaveBeenCalledWith(file, "dummy data", "utf8");
  });

  it("uses the default filename in an absolute directory", () => {
    const directory = path.resolve("generated");
    outputFile(directory, "dummy data");

    expect(fs.mkdirSync).toHaveBeenCalledWith(directory, { recursive: true });
    expect(fs.writeFileSync).toHaveBeenCalledWith(
      path.join(directory, OUTPUT_FILENAME),
      "dummy data",
      "utf8",
    );
  });

  it("should output file", () => {
    outputFile("./test.ts", "dummy data");

    expect(fs.writeFileSync).toHaveBeenCalledWith(path.resolve("test.ts"), "dummy data", "utf8");
  });

  it("should append filename", () => {
    outputFile("./", "dummy data");

    expect(fs.writeFileSync).toHaveBeenCalledWith(
      path.resolve(OUTPUT_FILENAME),
      "dummy data",
      "utf8",
    );
  });

  it("should create directory if it does not exist", () => {
    outputFile("./__404", "dummy data");

    const outputPath = path.resolve("__404");

    expect(fs.mkdirSync).toHaveBeenCalledWith(outputPath, { recursive: true });

    expect(fs.writeFileSync).toHaveBeenCalledWith(
      path.resolve(outputPath, OUTPUT_FILENAME),
      "dummy data",
      "utf8",
    );
  });
});
