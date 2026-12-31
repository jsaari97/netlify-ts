import { describe, expect, it } from "vitest";
import type { InterfaceDefinition, TypeNode, Relation } from "../types/definitions.js";
import { resolveRelations } from "./relation.js";

const relation = (collection: string, field: string): Relation => ({
  kind: "relation",
  collection,
  field,
});
const array = (item: TypeNode): TypeNode => ({ kind: "array", item });
const ref = (name: string): TypeNode => ({ kind: "reference", name });
const object = (name: string, fields: Record<string, TypeNode>): InterfaceDefinition => ({
  kind: "interface",
  name,
  properties: Object.entries(fields).map(([name, type]) => ({ name, required: true, type })),
});
const text = { kind: "primitive", name: "string" } as const;
const number = { kind: "primitive", name: "number" } as const;

describe("Structured relation resolution", () => {
  const authors = object("authors", {
    name: text,
    location: ref("Address"),
    status: ref("Status"),
    publisher: relation("publishers", "name"),
    images: array(ref("Image")),
    tags: array(text),
    "a; b": number,
  });
  const targets = [
    authors,
    object("Address", { zip: number }),
    object("Image", { url: text }),
    object("publishers", { name: text }),
  ];

  it.each([
    ["name", text],
    ["location.zip", number],
    ["*", ref("authors")],
    ["location.*", ref("Address")],
    ["publisher", text],
    ["status", ref("Status")],
    ["images.*.url", text],
    ["images.*", ref("Image")],
    ["tags", array(text)],
    ["tags.*", text],
    ["location.missing", { kind: "primitive", name: "any" }],
    ["missing.*", { kind: "primitive", name: "any" }],
    ["{{slug}}", text],
    ["a; b", number],
    ["unknown", { kind: "primitive", name: "any" }],
  ] as const)("resolves %s by field name", (field, expected) => {
    const source = object("posts", { author: relation("authors", field) });

    expect(resolveRelations([source, ...targets])[0]).toEqual(
      object("posts", { author: expected }),
    );
  });

  it("only returns wildcard references for known interfaces on flattened paths", () => {
    const source = object("posts", {
      profile: relation("authors", "profile.*"),
      age: relation("authors", "profile.age"),
      unknown: relation("missing", "*"),
    });
    const profile = object("authors_profile", { age: number });

    expect(resolveRelations([source, authors, profile])[0]).toEqual(
      object("posts", {
        profile: ref("authors_profile"),
        age: number,
        unknown: { kind: "primitive", name: "any" },
      }),
    );
  });

  it("preserves literal values, optional flags and keys that look like references", () => {
    const source = object("posts", {
      "~key": { kind: "literal", value: "~authors/name" },
      author: relation("authors", "name"),
    });
    source.properties[1].required = false;
    const original = structuredClone(source);

    expect(resolveRelations([source, authors])[0]).toEqual({
      ...source,
      properties: [source.properties[0], { name: "author", required: false, type: text }],
    });
    expect(source).toEqual(original);
  });

  it("uses mapped collection names and follows explicit references across delimiters", () => {
    const source = object("posts", { city: relation("writers", "address.city") });

    const result = resolveRelations(
      [
        source,
        object("Writer", { address: ref("Writer__Address") }),
        object("Writer__Address", { city: text }),
      ],
      {
        collectionNames: new Map([["writers", "Writer"]]),
        delimiter: "__",
      },
    );

    expect(result[0]).toEqual(object("posts", { city: text }));
  });

  it("handles list relations and chained arrays independently", () => {
    const names = relation("posts", "names");
    const input = object("posts", {
      names: array(relation("authors", "name")),
      other: names,
      firstName: relation("posts", "names.*"),
      groups: array(names),
      urls: array(relation("authors", "images.*.url")),
    });

    expect(resolveRelations([input, ...targets])[0]).toEqual(
      object("posts", {
        names: array(text),
        other: array(text),
        firstName: text,
        groups: array(array(text)),
        urls: array(text),
      }),
    );
  });

  it("applies each wildcard only to arrays in its own relation path", () => {
    const posts = object("posts", {
      names: array(relation("authors", "name.*")),
      firstName: relation("posts", "names.*"),
    });

    expect(resolveRelations([posts, ...targets])[0]).toEqual(
      object("posts", { names: array(text), firstName: text }),
    );
  });

  it.each([false, true])("rejects self references (multiple: %s)", (multiple) => {
    const self = relation("posts", "parent");

    expect(() =>
      resolveRelations([object("posts", { parent: multiple ? array(self) : self })]),
    ).toThrow("Circular relation: posts/parent -> posts/parent");
  });

  it("reports the complete path of a cycle across collections", () => {
    const posts = object("posts", { author: relation("authors", "post") });
    const writers = object("authors", { post: relation("posts", "author") });

    expect(() => resolveRelations([posts, writers])).toThrow(
      "Circular relation: authors/post -> posts/author -> authors/post",
    );
  });

  it.each([true, false])(
    "distinguishes slashes in collection and field names (source first: %s)",
    (sourceFirst) => {
      const source = object("posts", { link: relation("a", "b/id") });
      const middle = object("a", { "b/id": relation("a/b", "id") });
      const target = object("a/b", { id: number });
      const definitions = sourceFirst ? [source, middle, target] : [middle, target, source];

      const resolved = resolveRelations(definitions);

      expect(resolved).toContainEqual(object("posts", { link: number }));
      expect(resolved).toContainEqual(object("a", { "b/id": number }));
    },
  );

  it("allows independent references within a collection", () => {
    const id = relation("posts", "id");
    const posts = object("posts", { id: number, parent: id, related: array(id) });

    expect(resolveRelations([posts])[0]).toEqual(
      object("posts", { id: number, parent: number, related: array(number) }),
    );
  });

  it("allows a completed relation to occur again in the same path", () => {
    const category = object("category", { parent: relation("category", "*"), id: number });
    const posts = object("posts", { categoryId: relation("category", "parent.parent.id") });

    expect(resolveRelations([category, posts])[1]).toEqual(object("posts", { categoryId: number }));
  });

  it("reuses a list target without carrying over the caller's array depth", () => {
    const posts = object("posts", {
      groups: array(relation("authors", "tags")),
      tags: relation("authors", "tags"),
      first: relation("posts", "tags.*"),
    });

    expect(resolveRelations([posts, authors])[0]).toEqual(
      object("posts", { groups: array(array(text)), tags: array(text), first: text }),
    );
  });

  it("limits cached results to one resolution", () => {
    const posts = object("posts", { id: relation("authors", "id") });
    for (const id of [number, text]) {
      expect(resolveRelations([posts, object("authors", { id })])[0]).toEqual(
        object("posts", { id }),
      );
    }
  });

  it("resolves deep paths without recursive calls", () => {
    const path = "parent.".repeat(10000) + "id";
    const category = object("category", { parent: ref("category"), id: number });
    const posts = object("posts", { categoryId: relation("category", path) });

    expect(resolveRelations([category, posts])[1]).toEqual(object("posts", { categoryId: number }));
  });

  it("uses any for a missing collection and preserves the array", () => {
    const posts = object("posts", { authors: array(relation("missing", "name")) });

    expect(resolveRelations([posts])).toEqual([
      object("posts", { authors: array({ kind: "primitive", name: "any" }) }),
    ]);
  });

  it("rejects missing field names", () => {
    expect(() => resolveRelations([object("posts", { author: relation("authors", "") })])).toThrow(
      "Invalid relation reference",
    );
  });
});

it("uses the file name map before looking up the relation field", () => {
  const fileNames = new Map([["settings", new Map([["general", "SiteInfo"]])]]);
  const posts = object("posts", { cost: { ...relation("settings", "cost"), file: "general" } });
  const [resolved] = resolveRelations([posts, object("SiteInfo", { cost: number })], { fileNames });

  expect(resolved).toEqual(object("posts", { cost: number }));
});

it.each([true, false])(
  "isolates localized paths in the cache (translation first: %s)",
  (translationFirst) => {
    const callers = [translationFirst, !translationFirst].map((translated) => {
      const name = translated ? "Translated" : "Default";
      const target = { ...relation("authors", "details"), translated };
      return object(name, { first: target, again: target });
    });

    const result = resolveRelations(
      [
        ...callers,
        object("OriginalAuthor", { details: ref("OriginalDetails") }),
        object("TranslatedAuthor", { details: ref("TranslatedDetails") }),
      ],
      {
        localizedTargets: new Map([
          ["authors", { default: "OriginalAuthor", translation: "TranslatedAuthor" }],
        ]),
      },
    );

    expect(result).toContainEqual(
      object("Default", { first: ref("OriginalDetails"), again: ref("OriginalDetails") }),
    );
    expect(result).toContainEqual(
      object("Translated", { first: ref("TranslatedDetails"), again: ref("TranslatedDetails") }),
    );
  },
);
