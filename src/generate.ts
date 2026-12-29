import type { Definition } from "./types/definitions.js";
import { pullCollection } from "./collection.js";
import { DEFAULT_DELIMITER } from "./constants.js";
import { render } from "./render.js";
import type { NetlifyCMSConfig, NetlifyTsOptions } from "./types.js";
import { buildDefinitions, resolveRelations, resolveWidget } from "./widget.js";

const validateDelimiter = (delimiter: string): void => {
  if (/[^$\p{ID_Continue}\u200C\u200D]/u.test(delimiter)) {
    throw new Error(
      "Invalid delimiter. Use characters permitted in TypeScript identifiers or an empty string.",
    );
  }
};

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

  const widgets = config.collections
    .flatMap(pullCollection)
    .map(resolveWidget({ externalMediaLibrary: hasExternalMediaLibrary(config) }));
  const { definitions, collectionNames } = buildDefinitions(widgets, options);
  validateDefinitions(definitions);

  const resolved = resolveRelations(definitions, { collectionNames, delimiter });
  return render(resolved);
};

export const hasExternalMediaLibrary = (config: NetlifyCMSConfig): boolean =>
  !!config.media_library?.name && !!config.media_library?.config;
