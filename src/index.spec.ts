import { describe, expect, it } from "vitest";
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

    it("should throw error", () => {
      const t = () => createNetlifyTypes("404");
      expect(t).toThrow();
    });
  });
});
