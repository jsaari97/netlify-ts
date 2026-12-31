# Changelog

## 4.0.0 (unreleased)

See the [v3 migration guide](MIGRATION.md) for examples and the steps to update consumer code.

### Breaking changes

- The CLI now uses collection names by default, as the API does. Use `--label` for the previous CLI preference. Nested names, reserved names, names that start with digits and conflicting file names can change.
- Optional numbers and single relations can contain `""`. Number fields preserve an exact string default. Multiple relations to optional numeric IDs can contain empty strings.
- Optional selects can contain `null`. For multiple selects this applies to the whole selection. Code language properties and hidden fields are optional.
- Cloudinary image and file types account for global and field multiple settings. Optional arrays permit `""` on removal.
- Fields without a widget, `richtext` and `uuid` now generate strings. Data files and nested objects retain text fields named `body`. A separate Markdown body stays outside the entry.
- Localized collections generate distinct default and translation interfaces. Single-file roots require locale keys. Separate files and folders use a union for an unknown locale.
- File relations, wildcard paths, chained arrays and localized references can now produce more specific types. Check consumers that depended on `any` or an incorrect array depth.
- The generator rejects invalid delimiters, duplicate names, conflicting list discriminators, circular relations and invalid localization settings. The CLI protects the input file and replaces output symlinks instead of writing through them.
- Use Node.js 22.12 or later. The YAML loader uses the core schema with merge keys and checks configuration depth, size and circular references.

### Configuration compatibility

- Use `value_field` and `search_fields` for relations. The generator accepts legacy `valueField` and `searchFields` in YAML and TypeScript. At least one value key is required. The current value key takes precedence. Search settings do not change output types.
- Code fields accept either `keys.code` or `keys.lang` independently. The other key keeps its default. Code-only output remains a string.
- The deprecated `date` widget remains a string. Use `datetime` for new configurations. Explicit unknown YAML widgets still generate `any`.
- The package retains its default ESM export. Configuration types are not named package exports.
