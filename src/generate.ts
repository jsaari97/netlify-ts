import { localizationSettings, collectionLocalization } from "./localization.js";
import type { Definition } from "./types/definitions.js";
import { normalizeCollection } from "./collection.js";
import { DEFAULT_DELIMITER } from "./constants.js";
import { mediaLibrarySettings } from "./media-library.js";
import { render } from "./render.js";
import type { NetlifyCMSConfig, NetlifyTsOptions } from "./types.js";
import { validateDelimiter } from "./widget/naming.js";
import { buildDefinitions, resolveRelations, resolveWidget } from "./widget.js";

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
    if (definition.kind === "interface") {
      const fields = new Set<string>();
      for (const property of definition.properties) {
        if (fields.has(property.name)) {
          throw new Error(`Duplicate field "${property.name}" in "${name}".`);
        }
        fields.add(property.name);
      }
    }
  }
};

export const generateTypes = (config: NetlifyCMSConfig, options: NetlifyTsOptions = {}): string => {
  const delimiter = options.delimiter ?? DEFAULT_DELIMITER;
  validateDelimiter(delimiter);

  const resolve = resolveWidget(mediaLibrarySettings(config));
  localizationSettings(config.i18n);
  const widgets = config.collections.flatMap((collection) => {
    const localization = collectionLocalization(collection, config.i18n);
    return normalizeCollection(collection, localization?.structure === "single_file").map(
      (root, index) => ({
        ...resolve(root),
        fileCollection: root.fileCollection,
        localization,
        copyDuplicates: !collection.files || Boolean(collection.files[index].i18n),
      }),
    );
  });
  const { definitions, collectionNames, fileNames } = buildDefinitions(widgets, options);
  validateDefinitions(definitions);

  const resolved = resolveRelations(definitions, { collectionNames, fileNames, delimiter });
  return render(resolved);
};
