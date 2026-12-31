# netlify-ts

`netlify-ts` generates TypeScript interfaces and type aliases from a Decap CMS configuration.
Each entry type describes the data in one saved file.

## Installation

Use Node.js 22.12 or later.

```sh
npm install --save-dev netlify-ts
```

## Command line

Run this command from your project directory. Replace `config.yml` with the path to your Decap CMS configuration.

```sh
npx netlify-ts config.yml
```

The command writes `netlify-types.ts` to the current directory.
To change the output path, supply a second argument.

```sh
npx netlify-ts config.yml src/cms-types.ts
```

If you specify a directory, the command uses the file name `netlify-types.ts`.

Generate the types again after you change the configuration.

## JavaScript and TypeScript API

Import the default function. Supply a YAML file path or a configuration object.
The function returns TypeScript source code as a string.

### Config object

This example defines a product with a required name and an optional price.

```ts
import createNetlifyTypes from "netlify-ts";

const types = createNetlifyTypes({
  collections: [
    {
      name: "product",
      fields: [
        { name: "name", widget: "string" },
        { name: "price", widget: "number", required: false },
      ],
    },
  ],
}, { capitalize: true });

console.log(types);
```

The `capitalize` option changes the type name from `product` to `Product`.

```ts
export interface Product {
  name: string;
  price?: number | "";
}
```

The editor can omit `price`. If you clear the price, the editor saves an empty string.

## Options

For the API, supply the options as the second argument.

| Command line | API | Default | Function |
| --- | --- | --- | --- |
| `--label` | `label` | `false` | Use `label_singular`, then `label`, then `name` for type names. |
| `--capitalize` | `capitalize` | `false` | Capitalize each part of a type name. |
| `--delimiter` | `delimiter` | `_` | Separate the parts of a nested type name. |

## Features

- Interfaces for collections and nested objects
- Literal unions for select fields
- Discriminated unions for variable lists
- Relations across collections and files
- Optional fields and cleared values
- Separate types for default entries and translations
- JSON, YAML, TOML and Markdown front matter
- Custom type names

## Migration from v3

See the [migration guide](MIGRATION.md) for changes to type names, saved values and localization.
See [GitHub Releases](https://github.com/jsaari97/netlify-ts/releases) for release notes.

## License

[MIT](LICENSE)
