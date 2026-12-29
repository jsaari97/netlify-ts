import type { Collection, Field } from "./types.js";

export const pullCollection = (collection: Collection): Field[] => {
  if (Array.isArray(collection?.files)) {
    return collection.files.map((file) => {
      if (!Array.isArray(file?.fields)) {
        throw new Error(
          `File "${file?.name}" in collection "${collection.name}" must have a fields array.`,
        );
      }
      return { ...file, widget: "root" };
    });
  }

  if (!Array.isArray(collection?.fields)) {
    throw new Error(`Collection "${collection?.name}" must have a fields or files array.`);
  }

  return [{ ...collection, widget: "root" }];
};
