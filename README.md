# Decap CMS / Netlify CMS Type Generator

[![Build Status](https://img.shields.io/endpoint.svg?url=https%3A%2F%2Factions-badge.atrox.dev%2Fjsaari97%2Fnetlify-ts%2Fbadge%3Fref%3Dmaster&style=flat)](https://actions-badge.atrox.dev/jsaari97/netlify-ts/goto?ref=master)
![Supported Node versions](https://img.shields.io/node/v/netlify-ts)
[![Code coverage](https://img.shields.io/codecov/c/gh/jsaari97/netlify-ts)](https://app.codecov.io/gh/jsaari97/netlify-ts/)
![Project license](https://img.shields.io/npm/l/netlify-ts)

**Turn your Decap CMS (formerly Netlify CMS) collections into TypeScript types!**

<br />

This package generates a [TypeScript](https://www.typescriptlang.org/) schema of your [Decap CMS](https://decapcms.org/) (formerly Netlify CMS) content collections to be consumed by frontend apps for better type support.

# Features

- Primitive types, e.g. `string`, `number` and `boolean`
- Extract object widgets into own type interfaces
- Single and nested lists
- Multi-select and single option values
- Optional fields
- Unknown widgets resolve to `any` type
- Relation fields

## Decap content types

The legacy `date` widget is deprecated. Use `datetime` for new fields. Both widgets generate `string` properties.

Fields with no `widget`, richtext fields, and UUID fields generate `string`. An explicit unknown widget still generates `any`.

For front matter, the generator omits only the root `body` field. It keeps nested `body` fields and all `body` fields in JSON, YAML, and TOML data. The collection `format` takes precedence over the file path extension and the collection `extension`. The default is front matter.

Use `value_field` and `search_fields` for relations. The generator also accepts the legacy keys `valueField` and `searchFields`. If both value keys are present, `value_field` takes precedence. Search keys have no effect on the generated type.

A multiple relation to an optional numeric ID can contain an empty string, even when the relation is required. The generated type is `(number | "")[]`. The editor controls the minimum number of selections and their order.

For a relation to a file collection, set `file` to the file entry name. For example, use `collection: settings`, `file: general`, and `value_field: authors.*.id`. If file interface names conflict, the generator adds the collection name as a prefix.

### Cloudinary images and files

For the **Choose** control, the generator uses `string[]` if `media_library.config.multiple` is true in the global settings or the field settings. A field setting of false does not cancel a global setting of true. In this case, the editor permits one selection and saves it in an array. With neither setting enabled, the generator uses `string`.

For optional array fields, **Remove all** saves `""`. The generated type is `string[] | ""`. The field setting `allow_multiple` has no effect on the saved type.

The tests used Decap CMS 3.20.0 with a simulated Cloudinary library. They did not cover a live Cloudinary account or manual URL input.

# Installation

This package requires Node.js 22.12 or later. Use Node.js 24 for development.

```bash
npm install -D netlify-ts
```

# Usage

## CLI

The main method of usage is through the command-line. Having installed the package either globally or in project's `devDependencies`, simply call `netlify-ts` with a parameter pointing to your Decap CMS (formerly Netlify CMS) `config.yml` file.

```bash
npx netlify-ts path/to/config.yml
```

This generates a `netlify-types.ts` file in the project root containing types for your Decap CMS (formerly Netlify CMS) collections.

### Custom output location

You can also specify a custom output location by providing a second optional parameter. Omitting the filename outputs a file in the given directory with the default filename (`netlify-types.ts`). If a new directory name contains a period, add a trailing slash (for example, `generated.v4/`).

```bash
npx netlify-ts config.yml src/my-types.ts
```

## Programmatically

In case the CLI doesn't suit your workflow or you need to invoke the type generation inside your code, the project exposes a function that returns the generated types as a string.

### Config file

```javascript
import fs from "node:fs";
import createNetlifyTypes from "netlify-ts";

const types = createNetlifyTypes("config.yml");
fs.writeFileSync("cms-types.ts", types);
```

### Config object

```javascript
import fs from "node:fs";
import createNetlifyTypes from "netlify-ts";

const cmsConfig = { collections: [ ... ] };

const types = createNetlifyTypes(cmsConfig);
fs.writeFileSync("cms-types.ts", types);
```

# Options

| Option     | Default | Description |
| ---------- | ------- | ----------- |
| label      | `false` | Use `label_singular`, then `label`, then `name` for type names. |
| capitalize | `false` | Capitalize type names. |
| delimiter  | `_`     | Use an empty string or characters permitted inside a TypeScript identifier, such as `_`. |

The CLI and API use collection names by default. To keep the CLI output from version 3, add `--label`.

## CLI example

```bash
npx netlify-ts config.yml --label --capitalize
```

### Code example

```javascript
createNetlifyTypes("config.yml", { label: true, capitalize: true });
```

## Changes to generated type names

The generator now formats each part of a nested type name separately.
After you generate the types again, update imports and type references if the names changed.

| Collection | Object field | Delimiter | Previous name | New name |
| ---------- | ------------ | --------- | ------------- | -------- |
| `posts` | `_meta` | `_` (default) | `posts_meta` | `posts__meta` |
| `class` | `author` | empty string | `classauthor` | `_classauthor` |

The first example keeps the field's leading underscore after the delimiter.
The second example keeps the underscore prefix for a reserved collection name.

# How type generation works

The CLI and the JavaScript API use the same generation process.

1. [Load the configuration](src/input.ts) from YAML or a JavaScript object. Check the collections array and the limits on size and depth. Reject circular references.
2. [Normalize collections](src/collection.ts). Each folder collection or file entry becomes a root `Field`. Check the structure of nested fields.
3. [Resolve widgets](src/widget/resolve.ts). Convert each CMS `Field` to a `Widget`. Its `WidgetType` describes the value. The widget also records whether the field is required and whether it accepts multiple values.
4. [Build definitions](src/widget/transform.ts). Each `Definition` represents an interface or a type alias. A `TypeNode` describes a property or alias type. [Check for duplicate names](src/generate.ts).
5. [Resolve relations](src/widget/relation.ts) after all definitions are available. This lets a field refer to a collection that comes later in the configuration. Each `ResolvedDefinition` contains no unresolved relations.
6. [Render the definitions](src/render.ts) as TypeScript source text.

# License

MIT
