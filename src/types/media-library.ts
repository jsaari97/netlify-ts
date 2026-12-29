interface MediaLibraryOptions {
  multiple?: boolean;
}

// Named interfaces need no index signature. Inline configs can include provider options.
export type MediaLibraryConfig =
  | MediaLibraryOptions
  | (MediaLibraryOptions & Record<string, unknown>);

export interface NetlifyMediaLibrary {
  name?: string;
  config?: MediaLibraryConfig;
}
