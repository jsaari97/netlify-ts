import type { NetlifyCMSConfig } from "./types.js";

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
