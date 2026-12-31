import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { outputFile } from "./output.js";
import path from "node:path";
import fs from "node:fs";
import { OUTPUT_FILENAME } from "./constants.js";

let unlinkSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.spyOn(fs, "writeFileSync").mockImplementation(() => undefined);
  vi.spyOn(fs, "renameSync").mockImplementation(() => undefined);
  vi.spyOn(fs, "mkdirSync").mockImplementation(() => undefined);
  unlinkSpy = vi.spyOn(fs, "unlinkSync").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const expectWrittenAtomically = (file: string) => {
  expect(fs.writeFileSync).toHaveBeenCalledTimes(1);

  const [temporary, data, options] = vi.mocked(fs.writeFileSync).mock.calls[0];

  expect(path.dirname(temporary as string)).toBe(path.dirname(file));
  expect(data).toBe("dummy data");
  expect(options).toEqual({ encoding: "utf8", flag: "wx" });
  expect(fs.renameSync).toHaveBeenCalledWith(temporary, file);
  expect(temporary).not.toBe(file);
};

describe("File output", () => {
  it("writes to the specified absolute file path", () => {
    const file = path.resolve("generated", "types.ts");

    outputFile(file, "dummy data");

    expectWrittenAtomically(file);
  });

  it("uses the default filename in an absolute directory", () => {
    const directory = path.resolve("generated");

    outputFile(directory, "dummy data");

    expect(fs.mkdirSync).toHaveBeenCalledWith(directory, { recursive: true });

    expectWrittenAtomically(path.join(directory, OUTPUT_FILENAME));
  });

  it("writes to a relative file path", () => {
    outputFile("./test.ts", "dummy data");

    expectWrittenAtomically(path.resolve("test.ts"));
  });

  it("uses the default filename for the current directory", () => {
    outputFile("./", "dummy data");

    expectWrittenAtomically(path.resolve(OUTPUT_FILENAME));
  });

  it("creates the output directory if it does not exist", () => {
    const outputPath = path.resolve("__404");

    outputFile("./__404", "dummy data");

    expect(fs.mkdirSync).toHaveBeenCalledWith(outputPath, { recursive: true });

    expectWrittenAtomically(path.join(outputPath, OUTPUT_FILENAME));
  });

  it("removes the temporary file and rethrows when renaming fails", () => {
    vi.mocked(fs.renameSync).mockImplementation(() => {
      throw new Error("rename failed");
    });

    expect(() => outputFile("./test.ts", "dummy data")).toThrow("rename failed");

    const temporary = vi.mocked(fs.writeFileSync).mock.calls[0][0];

    expect(unlinkSpy).toHaveBeenCalledWith(temporary);
  });

  it("recognizes a trailing separator on a new directory with a period", () => {
    outputFile("generated.v4/", "dummy data");

    expectWrittenAtomically(path.resolve("generated.v4", OUTPUT_FILENAME));
  });
});
