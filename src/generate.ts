import { DEFAULT_DELIMITER } from "./constants.js";
import { getWidgetName } from "./widget/transform.js";
import { pullCollection } from "./collection.js";
import { appendExport, formatType } from "./output.js";
import { resolveRelations, resolveWidget, transformType } from "./widget.js";
import type { NetlifyCMSConfig, NetlifyTsOptions } from "./types.js";

export const generateTypes = (config: NetlifyCMSConfig, options: NetlifyTsOptions = {}): string => {
  const externalMediaLibrary = hasExternalMediaLibrary(config);

  const { label = false, capitalize = false, delimiter = DEFAULT_DELIMITER } = options;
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
