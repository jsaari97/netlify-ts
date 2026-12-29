import type { NetlifyCMSConfig } from "./types.js";

export const hasExternalMediaLibrary = (config: Pick<NetlifyCMSConfig, "media_library">): boolean =>
  Boolean(config.media_library?.name && config.media_library?.config);
