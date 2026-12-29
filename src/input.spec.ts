import { afterEach, describe, expect, it, vi } from "vitest";
import { load, YAMLException } from "js-yaml";
import fs from "fs";
import { loadConfig } from "./input.js";
import type { NetlifyCMSConfig } from "./types.js";

const mockConfigObject = load(fs.readFileSync("kitchen-sink.yml", "utf-8")) as NetlifyCMSConfig;

describe("Load configuration", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should return collections from yaml config file", () => {
    const { collections } = loadConfig("kitchen-sink.yml");

    expect(collections.length).toBeDefined();
    expect(collections).toEqual(mockConfigObject.collections);
  });

  it("should return collections from config object", () => {
    const { collections } = loadConfig(mockConfigObject);

    expect(collections.length).toBeDefined();
    expect(collections).toEqual(mockConfigObject.collections);
  });

  it("merges shared collection settings from YAML anchors", () => {
    vi.spyOn(fs, "readFileSync").mockReturnValueOnce(`
defaults: &defaults
  create: true
collections:
  - <<: *defaults
    name: posts
`);

    expect(loadConfig("config.yml").collections).toEqual([{ name: "posts", create: true }]);
  });

  it("rejects an empty YAML file", () => {
    vi.spyOn(fs, "readFileSync").mockReturnValueOnce("");
    expect(() => loadConfig("empty.yml")).toThrow(YAMLException);
  });

  it("rejects a YAML mapping in place of a collection list", () => {
    vi.spyOn(fs, "readFileSync").mockReturnValueOnce("collections: { name: posts }");
    expect(() => loadConfig("config.yml")).toThrow("collections must be an array");
  });

  it("rejects a string in place of a collection list", () => {
    const config = { collections: "posts" } as unknown as NetlifyCMSConfig;
    expect(() => loadConfig(config)).toThrow("collections must be an array");
  });

  it("accepts an empty collection list", () => {
    expect(loadConfig({ collections: [] })).toEqual({ collections: [] });
  });

  it("should throw if invalid filetype", () => {
    const t = () => loadConfig("src/input.ts");
    expect(t).toThrow("Invalid filetype, must be an yaml file");
  });

  it("should throw if malformed config file", () => {
    const t = () => loadConfig(".github/workflows/build-test.yml");
    expect(t).toThrow("Failed loading collections from config");
  });

  it("should throw if malformed config object", () => {
    const t = () => loadConfig({ foo: "bar" } as unknown as NetlifyCMSConfig);
    expect(t).toThrow("Failed loading collections from config");
  });
});
