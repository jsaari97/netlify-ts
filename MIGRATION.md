# Migrate from netlify-ts v3 to v4

Version 4 targets the values that a frontend reads from one file saved by Decap CMS 3.20.0. The generator reads the CMS configuration. It does not convert or validate existing entries.

## 1. Regenerate the types

Use Node.js 22.12 or later. Run these commands after v4 is available. Replace the paths with your project paths.

```sh
npm install --save-dev netlify-ts@4
npx netlify-ts config.yml src/netlify-types.ts
npx tsc --noEmit --strict
```

The v3 CLI preferred labels. The v4 CLI and API both use names by default. For example, a collection with `name: posts` and `label: Articles` now generates `posts`. Add `--label` to prefer labels. Set `label: true` in the API for the same result.

Check imports even if you use labels. The generator formats each name segment separately. For example, `posts_meta` becomes `posts__meta` for the field `_meta`. Reserved names and names that start with a digit get an underscore prefix. File entries with conflicting names get a collection prefix. Rename fields or change the naming options if generated names still conflict.

Use a separate output file. The CLI rejects the input file as an output path.
If the output directory is a symbolic link, the CLI writes `netlify-types.ts` in the target directory and keeps the link.
If the output file is a symbolic link, the CLI replaces the link. To update the target file, specify its path directly.

The YAML loader uses the core schema with merge keys. It rejects circular references and limits configuration size and depth.
Use an empty delimiter or characters that are valid inside a TypeScript identifier.

The [README example](README.md#config-object) uses the package default export. The package does not export a named configuration type. Import generated interfaces from your output file.

## 2. Handle missing and cleared values

Enable `strictNullChecks` in TypeScript. The `?` symbol permits a missing property.
A cleared field can still have a value. For example, an empty code editor can save `{ "code": "" }` with the default keys.

These examples show the property types before and after generation. `Status` represents a generated select alias.

| Configuration | v3 | v4 |
| --- | --- | --- |
| Optional number | `price?: number` | `price?: number \| ""` |
| Required number with default `"42"` | `count: number` | `count: number \| "42"` |
| Optional select | `status?: Status` | `status?: Status \| null` |
| Optional multiple select | `tags?: Status[]` | `tags?: Status[] \| null` |
| Code language | `lang: string` | `lang?: string` |
| Hidden field with default required setting | `data: any` | `data?: any` |
| Optional single relation to a numeric ID | `author?: number` | `author?: number \| ""` |
| Multiple relation to an optional numeric ID | `authors: number[]` | `authors: (number \| "")[]` |
| Optional Cloudinary image with only global multiple enabled | `photos?: string` | `photos?: string[] \| ""` |

For example, the following v3 code assumes that every present price is a number and every code object has a language.

```ts
const price = post.price?.toFixed(2);
const count = post.count.toFixed(0);
const language = post.snippet.lang.toLowerCase();
const names = post.authors.map(id => id.toString());
const photo = post.photos;
```

In v4, check the value before you use it. These checks keep zero as a valid price and ID. This example assumes that the quoted default is `"42"`.

```ts
const price = typeof post.price === "number" ? post.price.toFixed(2) : undefined;
const count = Number(post.count).toFixed(0);
const language = post.snippet.lang?.toLowerCase();
const names = post.authors.filter((id): id is number => typeof id === "number")
  .map(id => id.toString());
const photo = Array.isArray(post.photos) ? post.photos[0] : undefined;
```

A numeric default of `42` does not permit the string `"42"`. For a nonnumeric string default, check the value before conversion. For hidden fields, check both the presence and the type of the saved value. Existing entries can contain values that differ from the default.

For code fields, you can set `keys.code` or `keys.lang` independently. The other key keeps its default.
With `output_code_only: true`, the result is a string.

For selects, replace a check such as `post.status !== undefined` with `post.status != null` to exclude both missing and cleared values. Use `post.tags ?? []` if both cases mean an empty selection. A list of optional multiple selects can contain `[null]`. Its item type is `Status[] | null`. A selection cannot contain a null item.

## 3. Check relations and media

Use `value_field` for the saved relation value. Keep `valueField` in older configurations if necessary. When both are present, `value_field` wins. The search keys `search_fields` and `searchFields` do not affect the type.

- For a file target, specify the collection and the `file` entry name. A numeric field that previously gave `any` can now give `number`. Replace a string operation such as `cost.trim()` with the appropriate numeric operation, such as `cost.toFixed(2)`.
- A required single relation to an optional numeric ID still gives `number`. An optional one permits `""`. Multiple relations can retain an empty ID even when required. An empty multiple selection is `[]`.
- Check array depth on chained relations. For example, `authors.*.id` selects the ID of an item. A multiple caller adds its own array. A specified path that cannot be found still gives `any`. A missing value key or a circular reference causes an error.
- The Cloudinary **Choose** control saves an array when either global or field `media_library.config.multiple` is true. This includes a single selected file. Optional arrays permit `""` after **Remove all**. The tests used a simulated library. Live Cloudinary and manual URL input remain unverified.

## 4. Read the correct file structure

| File | Cleared optional number | Cleared optional select | Root text body |
| --- | --- | --- | --- |
| JSON | `""` | `null` | Property |
| YAML | `""` | `null` | Property |
| TOML | `""` | Absent | Property |
| Markdown with YAML front matter | `""` | `null` | Separate document text |

The tests use saved values for TOML. They do not test a TOML parser. For Markdown, pass only the front matter as the generated entry. Version 3 could omit nested text fields named `body`. Version 4 keeps them. Add these fields to test data when required.

Use `datetime` for new fields. Both `datetime` and the deprecated `date` widget generate strings. The installed `js-yaml` parser reads the unquoted timestamp `2025-02-03T10:15:00Z` as a string in YAML and YAML front matter. If your parser returns a date object, convert it at the parser boundary or configure it to preserve the string. Check the time zone before conversion.

## 5. Select the locale

Set `i18n.locales` and enable `i18n` on each localized collection.
With `i18n: true`, the collection uses the global default locale.
With an `i18n` object, the collection uses the first locale in its list unless you specify `default_locale` in that object.
This rule also applies when the collection uses the global locale list. The default must be in the locale list.
Localized file collections require `single_file`.

For a localized `posts` collection with English as the default and German as a translation, v3 generated a flat entry. With `single_file`, v4 requires both keys. The German object can be empty.

```ts
// v3
const heading = post.title;
```

```ts
// v4, single_file
const heading = post.de.title ?? post.en.title;
```

This example requires a translated title field. Mark it with `i18n: true`. The same lookup applies to a localized Markdown body. Fields marked `none` stay in the default entry. New translated list rows can contain independent values for fields marked `none` or `duplicate`.

For separate files and folders, use the specific interface when you know the locale.

```ts
import type { posts_default, posts_translation } from "./netlify-types.js";

function heading(original: posts_default, translated: posts_translation) {
  return translated.title ?? original.title;
}
```

Use the union `posts` only when the locale is unknown. A partial translation can satisfy the union even if it lacks required default fields. A relation from a nonlocalized entry uses the default target. A translated relation uses the translation interface.

## 6. Check existing content

Fields without a widget and the `richtext` and `uuid` widgets now give `string` instead of `any`. An explicit unknown YAML widget still gives `any`. Check custom widgets and serializers separately.

New variable list items require the discriminator, normally `type` or the configured `typeKey`. Do not use the discriminator name for another field in the same item. Older items can lack the discriminator. Check those entries and supply the correct discriminator before you use the generated union. The generator does not enforce minimum array lengths, selection order or editor validation rules.
