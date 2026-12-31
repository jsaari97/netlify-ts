import { describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import path from "node:path";
import createNetlifyTypes from "./index.js";
import { createWorkdir } from "./test/integration.js";
import type { Field } from "./types.js";
import { compileConfig } from "./test/config.js";

describe("Localized entry types", () => {
  const localizedFields = [
    { name: "title", i18n: true },
    { name: "subtitle", i18n: true },
    { name: "id", widget: "number", i18n: "duplicate" },
    { name: "internal", i18n: "none" },
    { name: "body", widget: "markdown", i18n: true },
  ] satisfies Field[];

  it.each([
    ["locales: []", "nonempty list of locale names"],
    ["locales: en", "nonempty list of locale names"],
    ['locales: [en, ""]', "nonempty list of locale names"],
    ["locales: [en, 42]", "nonempty list of locale names"],
    ["locales: [en, en]", "Duplicate locale name"],
    ["locales: [en], structure: unknown", 'Invalid localization structure "unknown"'],
  ])("rejects invalid YAML localization settings at both levels (%s)", (settings, message) => {
    const file = path.join(createWorkdir(), "config.yml");
    writeFileSync(
      file,
      `i18n: {${settings}}
collections: []`,
    );

    expect(() => createNetlifyTypes(file)).toThrow(message);

    writeFileSync(
      file,
      `i18n: {locales: [en, de]}
collections:
  - name: posts
    i18n: {${settings}}
    fields: []`,
    );

    expect(() => createNetlifyTypes(file)).toThrow(message);
  });

  it("allows partial object items in translated single-field lists", () => {
    compileConfig(
      {
        i18n: { locales: ["en", "de"], structure: "single_file" },
        collections: [
          {
            name: "Page",
            i18n: true,
            fields: [
              {
                name: "items",
                widget: "list",
                i18n: true,
                field: {
                  name: "item",
                  widget: "object",
                  fields: [
                    { name: "title", i18n: true },
                    { name: "rank", widget: "number", i18n: "none" },
                  ],
                },
              },
            ],
          },
        ],
      },
      `
        const page: Page = {
          en: { items: [{ title: "Start", rank: 1 }] },
          de: { items: [{ title: "Anfang" }, { rank: 2 }] },
        };
        page.de = {};

        // @ts-expect-error Default items require the rank.
        page.en.items = [{ title: "Start" }];

        // @ts-expect-error A translated rank must still be numeric.
        page.de.items = [{ rank: "2" }];

        // @ts-expect-error The list must retain its array dimension.
        page.de.items = { title: "Anfang" };
      `,
    );
  });

  it("requires the discriminator on each translated variable list item", () => {
    compileConfig(
      {
        i18n: { locales: ["en", "de"], structure: "single_file" },
        collections: [
          {
            name: "Page",
            i18n: true,
            fields: [
              {
                name: "blocks",
                widget: "list",
                i18n: true,
                types: [
                  {
                    name: "note",
                    widget: "object",
                    fields: [
                      { name: "text", i18n: true },
                      { name: "author", i18n: "duplicate" },
                    ],
                  },
                  { name: "link", widget: "object", fields: [{ name: "url", i18n: "none" }] },
                ],
              },
            ],
          },
        ],
      },
      `
        const page: Page = {
          en: { blocks: [{ type: "note", text: "Hello", author: "Sam" }] },
          de: {
            blocks: [
              { type: "note", text: "Hallo" },
              { type: "link", url: "/de" },
            ],
          },
        };

        // @ts-expect-error Default notes require the author.
        page.en.blocks = [{ type: "note", text: "Hello" }];

        // @ts-expect-error A translated item must identify its variant.
        page.de.blocks = [{ text: "Hallo" }];

        // @ts-expect-error A note cannot contain a link field.
        page.de.blocks = [{ type: "note", url: "/de" }];

        // @ts-expect-error The list has no image variant.
        page.de.blocks = [{ type: "image" }];
      `,
    );
  });

  it.each(["multiple_files", "multiple_folders"] as const)(
    "exports distinct entries for %s",
    (structure) => {
      const output = compileConfig(
        {
          i18n: { structure, locales: ["en", "de"] },
          collections: [{ name: "Post", i18n: true, fields: localizedFields }],
        },
        `
          const original: Post_default = { title: "Hello", subtitle: "World", id: 11, internal: "draft" };
          const missing: Post_translation = {};
          const partial: Post_translation = { title: "Hallo" };
          const file: Post = Math.random() ? original : partial;

          // @ts-expect-error The default entry needs the other fields.
          const incomplete: Post_default = { title: "Hello" };

          // @ts-expect-error This value belongs only to the default entry.
          const invalid: Post_translation = { internal: "draft" };
        `,
      );

      expect(output).toContain("export type Post = Post_default | Post_translation;");
      expect(output).not.toContain("body");
    },
  );

  it("requires each single-file locale and applies collection settings before file settings", () => {
    const fields = localizedFields.slice(0, 4);
    const override = {
      structure: "single_file" as const,
      locales: ["es", "fr"],
      default_locale: "fr",
    };

    const output = compileConfig(
      {
        i18n: { structure: "single_file", locales: ["de", "en", "pt-BR"], default_locale: "en" },
        collections: [
          { name: "Post", i18n: true, fields },
          { name: "Folder", i18n: override, fields },
          {
            name: "Pages",
            i18n: override,
            files: [
              { name: "About", i18n: { locales: ["it", "fi"], default_locale: "es" }, fields },
              { name: "Home", i18n: true, fields },
              { name: "Contact", i18n: false, fields },
              { name: "Info", fields },
            ],
          },
          { name: "Flat", i18n: false, files: [{ name: "Plain", i18n: true, fields }] },
        ],
      },
      `
        const original = { title: "Hello", subtitle: "World", id: 11, internal: "draft" };
        const post: Post = { en: original, de: {}, "pt-BR": { title: "Olá" } };

        // @ts-expect-error The de key is required even for an empty translation.
        const missing: Post = { en: original, "pt-BR": {} };

        // @ts-expect-error Default fields are required even when en is not first.
        const incomplete: Post = { en: {}, de: {}, "pt-BR": {} };
        const about: About = { fr: original, es: { title: "Hola", id: 11 } };
        const folder: Folder = about;
        const home: Home = about;
        const contact: Contact = { fr: original, es: { title: "Hola" } };
        const plain: Plain = original;

        // @ts-expect-error The file does not enable duplicate fields.
        contact.es.id = 11;

        // @ts-expect-error An omitted file setting also disables duplicate fields.
        const info: Info = { fr: original, es: { id: 11 } };
      `,
    );

    expect(output).toContain('"pt-BR": Post_translation;');
    expect(output).toContain("fr: About_default;");
    expect(output).toContain("es: About_translation;");
  });

  it("keeps localized Markdown bodies and distinguishes translated objects from new list rows", () => {
    const fields = [
      { name: "translated", i18n: true },
      { name: "copied", widget: "number", i18n: "duplicate" },
      { name: "local", widget: "number", i18n: "none" },
    ] satisfies Field[];

    const output = compileConfig(
      {
        i18n: { locales: ["en", "de"], structure: "single_file" },
        collections: [
          {
            name: "Story",
            i18n: true,
            fields: [
              { name: "body", widget: "markdown", i18n: true },
              { name: "details", widget: "object", i18n: true, fields },
              { name: "rows", widget: "list", i18n: true, fields },
              { name: "snippet", widget: "code", i18n: true },
            ],
          },
          {
            name: "Pages",
            i18n: true,
            files: [
              {
                name: "Page",
                file: "page.md",
                i18n: true,
                fields: [{ name: "body", widget: "text", i18n: true }],
              },
            ],
          },
        ],
      },
      `
        const original = { translated: "Hello", copied: 11, local: 12 };
        const story: Story = {
          en: { body: "Hello", details: original, rows: [original], snippet: { code: "hello" } },
          de: {
            body: "Hallo",
            details: { translated: "Hallo", copied: 11 },
            rows: [{ translated: "Zeile", copied: 21, local: 22 }, { translated: "Zwei" }],
            snippet: { code: "hallo" },
          },
        };
        const page: Page = { en: { body: "Hello" }, de: { body: "Hallo" } };

        // @ts-expect-error The translated object excludes the field marked none.
        story.de.details = { translated: "Hallo", local: 22 };

        // @ts-expect-error The default body is required inside the locale.
        const bad: Page = { en: {}, de: {} };

        // @ts-expect-error Code properties retain their widget requirements.
        story.de.snippet = {};
      `,
    );

    expect(output).toContain("body?: string;");
  });

  it.each(["multiple_files", "multiple_folders", "single_file"] as const)(
    "resolves relations to %s entry interfaces",
    (structure) => {
      const author = { widget: "relation", collection: "Authors", i18n: true } as const;
      const fields = [
        { ...author, name: "id", value_field: "id" },
        { ...author, name: "record", value_field: "*" },
      ];

      const output = compileConfig(
        {
          i18n: { structure, locales: ["en", "pt-BR"] },
          collections: [
            { name: "Plain", fields },
            { name: "Posts", i18n: true, fields },
            { name: "Authors", i18n: true, fields: [{ name: "id", widget: "number", i18n: true }] },
          ],
        },
        `
          const plain: Plain = { id: 11, record: { id: 11 } };
          const original: Posts_default = plain;
          const translation: Posts_translation = { id: 21, record: { id: 21 } };

          // @ts-expect-error The public root must not cause a fallback to any.
          plain.id = "11";

          // @ts-expect-error Translations still use numeric IDs.
          translation.id = "21";
        `,
      );

      expect(output).toContain("record: Authors_default;");
      expect(output).toContain("record?: Authors_translation;");
    },
  );

  it("accepts only empty objects for translations with no available fields", () => {
    const fields: Field[] = [{ name: "id", widget: "number", i18n: "none" }];

    const output = compileConfig(
      {
        i18n: { locales: ["en", "de"], structure: "single_file" },
        collections: [
          { name: "Post", i18n: true, fields },
          {
            name: "Nested",
            i18n: true,
            fields: [{ name: "details", widget: "object", i18n: true, fields }],
          },
          { name: "Unchanged", fields: [] },
        ],
      },
      `
        const saved: Post = { en: { id: 11 }, de: {} };

        // @ts-expect-error A locale requires an object.
        saved.de = 42;

        // @ts-expect-error The ID exists only in the default locale.
        saved.de = { id: 11 };
        const nested: Nested_translation = { details: {} };

        // @ts-expect-error Nested objects also exclude fields marked none.
        nested.details = { id: 11 };
      `,
    );

    expect(output).toContain("export interface Unchanged {}");
  });
});
