import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appendExport, formatType, outputFile } from "./output.js";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { OUTPUT_FILENAME } from "./constants.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

beforeEach(() => {
  vi.spyOn(fs, "existsSync").mockReturnValue(true);
  vi.spyOn(fs, "writeFileSync").mockImplementation(() => undefined);
  vi.spyOn(fs, "mkdirSync").mockImplementation(() => undefined as unknown as string);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Type formatting", () => {
  it("preserves punctuation and spaces inside select options", () => {
    const type = 'type Choice = "one; two" | "{ value  }" | "say \\"yes; please\\"";';
    expect(formatType(type)).toBe(type);
  });

  it("formats interfaces without splitting quoted keys or values", () => {
    expect(formatType('interface A { "a; b": string; kind: "{ x; y  }"; }')).toBe(
      'interface A {\n  "a; b": string;\n  kind: "{ x; y  }";\n}',
    );
  });

  it("should format interfaces", () => {
    expect(formatType("interface A { name: string; age: number; }")).toEqual(
      "interface A {\n  name: string;\n  age: number;\n}",
    );
  });

  it("should format type literals", () => {
    expect(formatType(`type A = "one" | "two" | "three";`)).toEqual(
      `type A = "one" | "two" | "three";`,
    );
  });
});

describe(`Appending 'export'`, () => {
  it("should append keyword", () => {
    expect(appendExport("interface MyInterface {}")).toEqual("export interface MyInterface {}");
  });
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

    expect(fs.writeFileSync).toHaveBeenCalledWith(
      path.resolve(__dirname, "../test.ts"),
      "dummy data",
      "utf8",
    );
  });

  it("should append filename", () => {
    outputFile("./", "dummy data");

    expect(fs.writeFileSync).toHaveBeenCalledWith(
      path.resolve(__dirname, "../", OUTPUT_FILENAME),
      "dummy data",
      "utf8",
    );
  });

  it("should create directory if it does not exist", () => {
    vi.mocked(fs.existsSync).mockReturnValue(false);
    outputFile("./__404", "dummy data");

    const outputPath = path.resolve(__dirname, "../__404");

    expect(fs.mkdirSync).toHaveBeenCalledWith(outputPath, { recursive: true });

    expect(fs.writeFileSync).toHaveBeenCalledWith(
      path.resolve(outputPath, OUTPUT_FILENAME),
      "dummy data",
      "utf8",
    );
  });
});
