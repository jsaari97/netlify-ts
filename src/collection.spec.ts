import { describe, expect, it } from "vitest";
import { pullCollection } from "./collection.js";

describe("Pull collection", () => {
  it("reports the collection name if both fields and files are missing", () => {
    // @ts-expect-error YAML input can omit required properties.
    expect(() => pullCollection({ name: "posts" })).toThrow(
      'Collection "posts" must have a fields or files array',
    );
  });

  it("reports a missing fields array in a file collection", () => {
    // @ts-expect-error YAML file entries can omit fields.
    expect(() => pullCollection({ name: "pages", files: [{ name: "about" }] })).toThrow(
      'File "about" in collection "pages" must have a fields array',
    );
  });

  it("should support file collections", () => {
    expect(
      pullCollection({
        name: "file",
        widget: "root",
        fields: [],
      }),
    ).toEqual([
      {
        name: "file",
        widget: "root",
        fields: [],
      },
    ]);
  });

  it("should support folder collections", () => {
    expect(
      pullCollection({
        name: "folder",
        widget: "root",
        files: [
          {
            name: "folder",
            widget: "root",
            fields: [],
          },
        ],
        fields: [],
      }),
    ).toEqual([
      {
        name: "folder",
        widget: "root",
        fields: [],
      },
    ]);
  });
});
