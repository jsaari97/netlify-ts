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

  it("rejects circular config objects", () => {
    const field: Record<string, unknown> = { name: "nested", widget: "object" };
    field.fields = [field];
    const config = {
      collections: [{ name: "posts", widget: "root", fields: [field] }],
    } as unknown as NetlifyCMSConfig;

    expect(() => loadConfig(config)).toThrow("circular references");
  });

  it("rejects YAML aliases that expand to too many nodes", () => {
    let yaml = "defs0: &defs0\n  - { name: leaf, widget: string }\n";
    for (let depth = 1; depth <= 12; depth++) {
      yaml += `defs${depth}: &defs${depth}\n`;
      for (let index = 0; index < 4; index++) {
        yaml += `  - { name: f${depth}_${index}, widget: object, fields: *defs${depth - 1} }\n`;
      }
    }
    yaml += "collections:\n  - name: posts\n    widget: root\n    fields: *defs12\n";
    vi.spyOn(fs, "readFileSync").mockReturnValueOnce(yaml);

    expect(() => loadConfig("config.yml")).toThrow("too many nodes");
  });

  it("rejects config objects nested too deeply", () => {
    let field: Record<string, unknown> = { name: "value", widget: "string" };
    for (let depth = 0; depth < 300; depth++) {
      field = { name: `level${depth}`, widget: "object", fields: [field] };
    }
    const config = {
      collections: [{ name: "posts", widget: "root", fields: [field] }],
    } as unknown as NetlifyCMSConfig;

    expect(() => loadConfig(config)).toThrow("nested too deeply");
  });
});
