import type { Definition } from "./types/definitions.js";
import { normalizeCollection } from "./collection.js";
import { DEFAULT_DELIMITER } from "./constants.js";
import { hasExternalMediaLibrary } from "./media-library.js";
import { render } from "./render.js";
import type { NetlifyCMSConfig, NetlifyTsOptions } from "./types.js";
import { validateDelimiter } from "./widget/naming.js";
import { buildDefinitions, resolveRelations, resolveWidget } from "./widget.js";

const validateDefinitions = (definitions: readonly Definition[]): void => {
  const names = new Set<string>();
  for (const { name } of definitions) {
    if (names.has(name)) {
      throw new Error(
        `Duplicate generated type name "${name}". Rename a collection or field, or change the naming options.`,
      );
    }
    names.add(name);
  }
};

export const generateTypes = (config: NetlifyCMSConfig, options: NetlifyTsOptions = {}): string => {
  const delimiter = options.delimiter ?? DEFAULT_DELIMITER;
  validateDelimiter(delimiter);

  const resolve = resolveWidget({ externalMediaLibrary: hasExternalMediaLibrary(config) });
  const widgets = config.collections
    .flatMap(normalizeCollection)
    .map((root) => ({ ...resolve(root), fileCollection: root.fileCollection }));
  const { definitions, collectionNames, fileNames } = buildDefinitions(widgets, options);
  validateDefinitions(definitions);

  const resolved = resolveRelations(definitions, { collectionNames, fileNames, delimiter });
  return render(resolved);
};
