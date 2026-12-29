import { DEFAULT_DELIMITER, DEFAULT_LABEL } from "./constants.js";
import { getWidgetName } from "./widget/transform.js";
import { pullCollection } from "./collection.js";
import { appendExport, formatType } from "./output.js";
import { resolveRelations, resolveWidget, transformType } from "./widget.js";
import type { NetlifyCMSConfig, NetlifyTsOptions } from "./types.js";

export const generateTypes = (config: NetlifyCMSConfig, options: NetlifyTsOptions = {}): string => {
  const externalMediaLibrary = hasExternalMediaLibrary(config);

  const { label = DEFAULT_LABEL, capitalize = false, delimiter = DEFAULT_DELIMITER } = options;
  if (/[^$\p{ID_Continue}\u200C\u200D]/u.test(delimiter)) {
    throw new Error(
      "Invalid delimiter. Use characters permitted in TypeScript identifiers or an empty string.",
    );
  }

  const widgets = config.collections
    .flatMap(pullCollection)
    .map(resolveWidget({ externalMediaLibrary }));
  const collectionNames = new Map(
    widgets.map((widget) => [widget.name, getWidgetName(widget, label, capitalize, delimiter)]),
  );

  return widgets
    .reduce(transformType(options), [[], []])
    .flat()
    .map(resolveRelations({ collectionNames, delimiter }))
    .map(formatType)
    .map(appendExport)
    .join("\n\n")
    .replace(/^/, "/* eslint-disable */\n")
    .concat("\n");
};

export const hasExternalMediaLibrary = (config: NetlifyCMSConfig): boolean =>
  !!config.media_library?.name && !!config.media_library?.config;
