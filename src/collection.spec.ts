import { describe, expect, it } from "vitest";
import { pullCollection } from "./collection.js";

describe("Pull collection", () => {
  it("reports the collection name if both fields and files are missing", () => {
    expect(() => pullCollection({ name: "posts" })).toThrow(
      'Collection "posts" must have a fields or files array',
    );
  });

  it("reports a missing fields array in a file collection", () => {
    expect(() => pullCollection({ name: "pages", files: [{ name: "about" }] })).toThrow(
      'File "about" in collection "pages" must have a fields array',
    );
  });

  it("should support file collections", () => {
    expect(
      pullCollection({
        name: "pages",
        files: [{ name: "about", fields: [] }],
      }),
    ).toEqual([{ name: "about", widget: "root", fields: [] }]);
  });

  it("should support folder collections", () => {
    expect(
      pullCollection({
        name: "posts",
        fields: [],
      }),
    ).toEqual([
      {
        name: "posts",
        widget: "root",
        fields: [],
      },
    ]);
  });

  it("prefers files when both files and fields are provided", () => {
    expect(
      pullCollection({
        name: "settings",
        files: [{ name: "general", fields: [] }],
        fields: [],
      }),
    ).toEqual([{ name: "general", widget: "root", fields: [] }]);
  });
});
