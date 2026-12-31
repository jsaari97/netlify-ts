import { resolveWidget } from "./widget/resolve.js";
import { expect, it } from "vitest";
import { generateTypes } from "./generate.js";
import { createLocalizationResolver, translatedType } from "./localization.js";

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

it("uses the first collection locale when the global default is implicit", () => {
  const output = generateTypes({
    i18n: { locales: ["en", "de"], structure: "single_file" },
    collections: [{ name: "posts", fields: [], i18n: { locales: ["fr", "es"] } }],
  });

  expect(output).toContain("fr: posts_default;");
  expect(output).toContain("es: posts_translation;");
});

it("uses the first collection locale even when the global default is explicit", () => {
  const resolve = createLocalizationResolver(global);

  const settings = resolve({ name: "posts", fields: [], i18n: { locales: ["fr", "es"] } });

  expect(settings?.default_locale).toBe("fr");
});

it("requires locales when a collection enables localization without global settings", () => {
  expect(() =>
    generateTypes({
      collections: [{ name: "posts", fields: [], i18n: true }],
    }),
  ).toThrow("nonempty list of locale names");
});

it("inherits the global default only when i18n is true", () => {
  const resolve = createLocalizationResolver({ ...global, default_locale: "pt-BR" });

  const inherited = resolve({ name: "posts", fields: [], i18n: true });
  const overridden = resolve({ name: "news", fields: [], i18n: {} });

  expect(inherited?.default_locale).toBe("pt-BR");
  expect(overridden?.default_locale).toBe("en");
});

it("uses collection locales and ignores file locale overrides", () => {
  const resolve = createLocalizationResolver(global);

  expect(resolve({ name: "posts", fields: [], i18n: overrides })).toEqual(overrides);
  expect(
    resolve({
      name: "pages",
      files: [{ name: "about", fields: [], i18n: { locales: ["it", "fi"], default_locale: "es" } }],
      i18n: overrides,
    }),
  ).toEqual(overrides);
  expect(
    resolve({ name: "pages", files: [{ name: "about", fields: [], i18n: true }], i18n: false }),
  ).toBeUndefined();
});

it.each(["multiple_files", "multiple_folders"] as const)(
  "rejects %s on localized file collections and files",
  (structure) => {
    const resolve = createLocalizationResolver({ ...global, structure });
    const file = { name: "about", fields: [] };

    expect(() => resolve({ name: "pages", i18n: true, files: [file] })).toThrow(
      "require single_file",
    );
    expect(() =>
      resolve({ name: "pages", i18n: overrides, files: [{ ...file, i18n: { structure } }] }),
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
    const translation = translatedType(entry.type, copy);

    expect(translation).toMatchObject({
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
