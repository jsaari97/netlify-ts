import { describe, expect, it } from "vitest";
import createNetlifyTypes from "./index.js";
import { hasExternalMediaLibrary } from "./media-library.js";

describe("hasExternalMediaLibrary()", () => {
  it("returns false when no media library is defined", () => {
    expect(hasExternalMediaLibrary({})).toBe(false);
  });

  it("returns false when name or config is missing", () => {
    expect(hasExternalMediaLibrary({ media_library: {} })).toBe(false);
    expect(hasExternalMediaLibrary({ media_library: { name: "test" } })).toBe(false);
    expect(hasExternalMediaLibrary({ media_library: { config: {} } })).toBe(false);
  });

  it("accepts a named media library with an empty config", () => {
    expect(hasExternalMediaLibrary({ media_library: { name: "test", config: {} } })).toBe(true);
  });

  it("returns true when media library name and config are defined", () => {
    expect(
      hasExternalMediaLibrary({
        media_library: { name: "test", config: { multiple: true } },
      }),
    ).toBe(true);
  });
});

describe("Media library configuration", () => {
  it("accepts field settings from an interface without an index signature", () => {
    interface Settings {
      multiple: boolean;
    }
    const config: Settings = { multiple: true };

    const types = createNetlifyTypes({
      media_library: { name: "test", config: { cloud_name: "example" } },
      collections: [
        {
          name: "posts",
          fields: [{ widget: "image", name: "photos", media_library: { config } }],
        },
      ],
    });

    expect(types).toContain("photos: string[];");
  });
});

it("keeps global multiple and Cloudinary removal behavior out of other providers", () => {
  const output = createNetlifyTypes({
    media_library: { name: "other", config: { multiple: true } },
    collections: [
      {
        name: "Entry",
        fields: [
          { name: "image", widget: "image" },
          {
            name: "files",
            widget: "file",
            required: false,
            media_library: { config: { multiple: true } },
          },
        ],
      },
    ],
  });

  expect(output).toContain("image: string;");
  expect(output).toContain("files?: string[];");
});
