import { resolveWidget } from "./widget.js";
import { expect, it } from "vitest";
import { generateTypes } from "./generate.js";
import { collectionLocalization, translatedEntry } from "./localization.js";

const i18n = {
  locales: ["en", "pt-BR"],
  default_locale: "en",
  structure: "multiple_folders",
} as const;
const global = { ...i18n, locales: [...i18n.locales] };
const overrides = {
  locales: ["es", "fr"],
  default_locale: "fr",
  structure: "single_file" as const,
};

it("checks global and collection defaults independently", () => {
  expect(() =>
    generateTypes({ i18n: { ...global, default_locale: "de" }, collections: [] }),
  ).toThrow('Default locale "de"');
  expect(() =>
    generateTypes({
      i18n: global,
      collections: [{ name: "posts", fields: [], i18n: { default_locale: "de" } }],
    }),
  ).toThrow('Default locale "de"');
});

it("uses collection locales and ignores file locale overrides", () => {
  expect(collectionLocalization({ name: "posts", fields: [], i18n: overrides }, global)).toEqual(
    overrides,
  );
  expect(
    collectionLocalization(
      {
        name: "pages",
        files: [
          { name: "about", fields: [], i18n: { locales: ["it", "fi"], default_locale: "es" } },
        ],
        i18n: overrides,
      },
      global,
    ),
  ).toEqual(overrides);
  expect(
    collectionLocalization(
      { name: "pages", files: [{ name: "about", fields: [], i18n: true }], i18n: false },
      global,
    ),
  ).toBeUndefined();
});

it.each(["multiple_files", "multiple_folders"] as const)(
  "rejects %s on localized file collections and files",
  (structure) => {
    const file = { name: "about", fields: [] };
    expect(() =>
      collectionLocalization(
        { name: "pages", i18n: true, files: [file] },
        { ...global, structure },
      ),
    ).toThrow("require single_file");
    expect(() =>
      collectionLocalization(
        { name: "pages", i18n: overrides, files: [{ ...file, i18n: { structure } }] },
        global,
      ),
    ).toThrow("require single_file");
  },
);

it.each([true, false])(
  "keeps typed values in partial translations (copy duplicates: %s)",
  (copy) => {
    const entry = resolveWidget()({
      name: "post",
      widget: "root",
      fields: [
        { name: "title", i18n: true },
        { name: "id", widget: "number", i18n: "duplicate" },
        { name: "private", i18n: "none" },
        { name: "rating", widget: "number", i18n: "translate" },
      ],
    });
    const translation = translatedEntry(entry, copy);
    expect(translation.type).toMatchObject({
      fields: [
        { name: "title", required: false },
        ...(copy
          ? [{ name: "id", required: false, type: { kind: "primitive", name: "number" } }]
          : []),
        { name: "rating", required: false, type: { kind: "primitive", name: "number" } },
      ],
    });
    expect(entry.type).toMatchObject({
      fields: [{ required: true }, { required: true }, { required: true }, { required: true }],
    });
  },
);

it("reports collisions with generated entry names", () => {
  expect(() =>
    generateTypes({
      i18n: global,
      collections: [
        { name: "Posts", i18n: true, fields: [] },
        { name: "Posts_default", fields: [] },
      ],
    }),
  ).toThrow('Duplicate generated type name "Posts_default"');
});

it("uses the localized file interface with custom names", () => {
  const output = generateTypes(
    {
      i18n: { structure: "single_file", locales: ["en", "pt-BR"] },
      collections: [
        {
          name: "Posts",
          i18n: true,
          fields: [
            {
              name: "target",
              widget: "relation",
              collection: "Pages",
              file: "Author",
              value_field: "details",
              i18n: true,
            },
          ],
        },
        {
          name: "Pages",
          i18n: true,
          files: [
            {
              name: "Author",
              i18n: true,
              fields: [
                {
                  name: "details",
                  widget: "object",
                  i18n: true,
                  fields: [{ name: "id", widget: "number", i18n: true }],
                },
              ],
            },
          ],
        },
      ],
    },
    { capitalize: true, delimiter: "" },
  );
  expect(output).toContain("target: AuthorDefaultDetails;");
  expect(output).toContain("target?: AuthorTranslationDetails;");
});
