import { describe, expect, it } from "vitest";
import { resolveRelations } from "./relation.js";

describe("resolveRelation", () => {
  const types = [
    'type authors_status_options = "active" | "inactive";',
    "interface publisher { name: string; }",
    "interface authors_location { city: string; zip: number; }",
    "interface authors { name: string; location: authors_location; publisher: ~publisher/name; status: authors_status_options; }",
  ];

  it("preserves tildes in select options, including text that looks like a relation", () => {
    const options = 'type choices = "~" | "~authors/name" | "about \\"~10\\"";';
    expect(resolveRelations([...types, options]).at(-1)).toBe(options);
  });

  it("resolves relations beside quoted keys and literal values", () => {
    const input = 'interface posts { "~key": "~authors/name"; author: ~authors/name; }';
    expect(resolveRelations([...types, input]).at(-1)).toBe(
      'interface posts { "~key": "~authors/name"; author: string; }',
    );
  });

  it("should resolve simple relations", () => {
    const input = [...types, "interface posts { title: string; author?: ~authors/name; }"];

    expect(resolveRelations(input)[input.length - 1]).toEqual(
      "interface posts { title: string; author?: string; }",
    );
  });

  it("should resolve nested relations", () => {
    const input = [
      ...types,
      "interface posts { title: string; author_zip: ~authors/location.zip; }",
    ];

    expect(resolveRelations(input)[input.length - 1]).toEqual(
      "interface posts { title: string; author_zip: number; }",
    );
  });

  it("should resolve object relations", () => {
    const input = [...types, "interface posts { title: string; author: ~authors/*; }"];

    expect(resolveRelations(input)[input.length - 1]).toEqual(
      "interface posts { title: string; author: authors; }",
    );
  });

  it("should resolve nested object relations", () => {
    const input = [
      ...types,
      "interface posts { title: string; author_location: ~authors/location.*; }",
    ];

    expect(resolveRelations(input)[input.length - 1]).toEqual(
      "interface posts { title: string; author_location: authors_location; }",
    );
  });

  it("should resolve nested relations", () => {
    const input = [...types, "interface posts { title: string; publisher: ~authors/publisher; }"];

    expect(resolveRelations(input)[input.length - 1]).toEqual(
      "interface posts { title: string; publisher: string; }",
    );
  });

  it("should resolve literal relations", () => {
    const input = [...types, "interface posts { title: string; author_status: ~authors/status; }"];

    expect(resolveRelations(input)[input.length - 1]).toEqual(
      "interface posts { title: string; author_status: authors_status_options; }",
    );
  });

  it("should resolve list relations", () => {
    const input = [
      ...types,
      "interface posts_image { url: string; }",
      "interface posts { title: string; post_image: ~posts/image.*.url; }",
    ];

    expect(resolveRelations(input)[input.length - 1]).toEqual(
      "interface posts { title: string; post_image: string; }",
    );
  });

  it("should resolve list array relations", () => {
    const input = [
      ...types,
      "interface posts_image { url: string; }",
      "interface posts { title: string; post_images: ~posts/image.*.url[]; }",
    ];

    expect(resolveRelations(input)[input.length - 1]).toEqual(
      "interface posts { title: string; post_images: string[]; }",
    );
  });

  it("should resolve template relations", () => {
    const input = [...types, "interface posts { title: string; author: ~authors/{{slug}}; }"];

    expect(resolveRelations(input)[input.length - 1]).toEqual(
      "interface posts { title: string; author: string; }",
    );
  });

  it("should support custom delimiter", () => {
    const input = [
      "interface authors__location { city: string; }",
      "interface authors { location: authors__location; }",
      "interface posts { author__location: ~authors/location.*; }",
    ];

    expect(resolveRelations(input, { delimiter: "__" })[input.length - 1]).toEqual(
      "interface posts { author__location: authors__location; }",
    );
  });

  it("preserves array dimensions across chained relations", () => {
    const input = [
      "interface authors { name: string; }",
      "interface posts { names: ~authors/name[]; }",
      "interface index { names: ~posts/names; groups: ~posts/names[]; }",
    ];

    expect(resolveRelations(input).at(-1)).toBe(
      "interface index { names: string[]; groups: string[][]; }",
    );
  });

  it("detects cycles through multiple-value relations", () => {
    const input = ["interface posts { related: ~posts/related[]; }"];
    expect(() => resolveRelations(input)).toThrow(
      "Circular relation: posts/related -> posts/related",
    );
  });

  it("reports a field that refers to itself", () => {
    const input = ["interface posts { parent: ~posts/parent; }"];

    expect(() => resolveRelations(input)).toThrow(
      "Circular relation: posts/parent -> posts/parent",
    );
  });

  it("reports the path of a cycle across collections", () => {
    const input = [
      "interface posts { author: ~authors/post; }",
      "interface authors { post: ~posts/author; }",
    ];

    expect(() => resolveRelations(input)).toThrow(
      "Circular relation: authors/post -> posts/author -> authors/post",
    );
  });

  it("allows separate fields to refer to the same field in their collection", () => {
    const input = ["interface posts { id: number; parent: ~posts/id; related: ~posts/id[]; }"];

    expect(resolveRelations(input)).toEqual([
      "interface posts { id: number; parent: number; related: number[]; }",
    ]);
  });

  it("resolves deep paths without recursive calls", () => {
    const path = "parent.".repeat(10000) + "id";
    const input = [
      "interface category { parent: category; id: number; }",
      `interface posts { categoryId: ~category/${path}; }`,
    ];
    expect(resolveRelations(input).at(-1)).toBe("interface posts { categoryId: number; }");
  });

  it("should throw for malformed relation references", () => {
    const input = [...types, "interface posts { title: string; author: ~authors; }"];

    expect(() => resolveRelations(input)).toThrow("Invalid relation reference");
  });
});
