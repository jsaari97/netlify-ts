import type { Field, NetlifyCMSConfig, Widget } from "./types.js";

export const hasExternalMediaLibrary = (config: Pick<NetlifyCMSConfig, "media_library">): boolean =>
  Boolean(config.media_library?.name && config.media_library?.config);

export interface MediaLibrarySettings {
  provider?: string;
  multiple?: boolean;
}

export function mediaLibrarySettings(
  config: Pick<NetlifyCMSConfig, "media_library">,
): MediaLibrarySettings {
  const library = config.media_library;
  if (library?.name !== "cloudinary" && !hasExternalMediaLibrary(config)) return {};
  return { provider: library?.name, multiple: library?.config?.multiple };
}

export function resolveMedia(
  field: Extract<Field, { widget: "file" | "image" }>,
  settings: MediaLibrarySettings,
): Pick<Widget, "multiple" | "type"> {
  const cloudinary = settings.provider === "cloudinary";
  const multiple = Boolean(
    (cloudinary && settings.multiple) ||
    (settings.provider && field.media_library?.config?.multiple),
  );
  const item = { kind: "primitive", name: "string" } as const;
  if (!cloudinary || !multiple || field.required !== false) return { multiple, type: item };

  // Remove all clears the entire array. Only an enclosing list adds another dimension.
  return {
    multiple: false,
    type: {
      kind: "union",
      members: [
        { kind: "array", item },
        { kind: "literal", value: "" },
      ],
    },
  };
}
