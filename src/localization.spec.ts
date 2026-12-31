import { expect, it } from "vitest";
import { generateTypes } from "./generate.js";
import { collectionLocalization } from "./localization.js";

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
