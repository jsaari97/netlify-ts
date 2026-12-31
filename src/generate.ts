import { createLocalizationResolver } from "./localization.js";
import type { Definition, InterfaceDefinition } from "./types/definitions.js";
import { normalizeCollection } from "./collection.js";
import { DEFAULT_DELIMITER } from "./constants.js";
import { mediaLibrarySettings } from "./media-library.js";
import { render } from "./render.js";
import type { NetlifyCMSConfig, NetlifyTsOptions } from "./types.js";
import { validateDelimiter } from "./widget/naming.js";
import { resolveRelations } from "./widget/relation.js";
import { resolveWidget } from "./widget/resolve.js";
import { buildDefinitions } from "./widget/transform.js";

function validateFieldNames({ name, properties }: InterfaceDefinition): void {
  const fields = new Set<string>();

  for (const property of properties) {
    if (fields.has(property.name)) {
      throw new Error(`Duplicate field "${property.name}" in "${name}".`);
    }

    fields.add(property.name);
  }
}

const validateDefinitions = (definitions: readonly Definition[]): void => {
  const names = new Set<string>();

  for (const definition of definitions) {
    const { name } = definition;
    if (names.has(name)) {
      throw new Error(
        `Duplicate generated type name "${name}". Rename a collection or field, or change the naming options.`,
      );
    }

    names.add(name);

    if (definition.kind === "interface") validateFieldNames(definition);
  }
};

export const generateTypes = (config: NetlifyCMSConfig, options: NetlifyTsOptions = {}): string => {
  const delimiter = options.delimiter ?? DEFAULT_DELIMITER;
  validateDelimiter(delimiter);

  const resolve = resolveWidget(mediaLibrarySettings(config));
  const resolveLocalization = createLocalizationResolver(config.i18n);

  const widgets = config.collections.flatMap((collection) => {
    const localization = resolveLocalization(collection);
    return normalizeCollection(collection, localization?.structure === "single_file").map(
      (root) => ({
        ...resolve(root),
        fileCollection: root.fileCollection,
        localization,
        copyDuplicates: root.fileCollection === undefined || Boolean(root.i18n),
      }),
    );
  });

  const { definitions, ...targets } = buildDefinitions(widgets, options);
  validateDefinitions(definitions);

  const resolved = resolveRelations(definitions, { ...targets, delimiter });
  return render(resolved);
};
