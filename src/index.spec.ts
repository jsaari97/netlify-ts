import fs from "node:fs";
import { describe, expect, it, vi } from "vitest";
import createNetlifyTypes from "./index.js";

describe("Program API", () => {
  describe("Synchronous", () => {
    it("uses collection names by default", () => {
      const types = createNetlifyTypes("kitchen-sink.yml");

      expect(types).toContain("export interface posts {\n  title: string;");
    });

    it("uses the singular label when labels are enabled", () => {
      const types = createNetlifyTypes("kitchen-sink.yml", { label: true });

      expect(types).toContain("export interface Post {");
    });

    it("generates types from a configuration object", () => {
      const types = createNetlifyTypes({
        collections: [
          {
            name: "articles",
            widget: "root",
            fields: [{ name: "published", widget: "boolean" }],
          },
        ],
      });

      expect(types).toContain("export interface articles {\n  published: boolean;\n}");
    });

    it("rejects unsupported configuration file extensions", () => {
      expect(() => createNetlifyTypes("config.json")).toThrow("Invalid filetype");
    });
  });
});

describe("Decap string fields", () => {
  it("uses string for an omitted widget, richtext and UUID in object input", () => {
    const types = createNetlifyTypes({
      collections: [
        {
          name: "posts",
          fields: [
            { name: "title" },
            { name: "summary", widget: "richtext", required: false },
            { name: "id", widget: "uuid" },
          ],
        },
      ],
    });

    expect(types).toContain("title: string;\n  summary?: string;\n  id: string;");
  });

  it("distinguishes omitted and unknown widgets in YAML", () => {
    const read = vi.spyOn(fs, "readFileSync").mockReturnValueOnce(`
collections:
  - name: posts
    fields:
      - {name: title}
      - {name: summary, widget: richtext}
      - {name: id, widget: uuid}
      - {name: custom, widget: unknown}
`);
    try {
      expect(createNetlifyTypes("config.yml")).toContain(
        "title: string;\n  summary: string;\n  id: string;\n  custom: any;",
      );
    } finally {
      read.mockRestore();
    }
  });
});
