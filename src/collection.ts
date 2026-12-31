import type { Field } from "./types.js";

type UnknownRecord = Record<string, unknown>;
type NamedRecord = UnknownRecord & { name: string };

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isArray = (value: unknown): value is unknown[] => Array.isArray(value);

function assertNamedRecord(value: unknown, message: string): asserts value is NamedRecord {
  if (!isRecord(value) || typeof value.name !== "string") {
    throw new Error(message);
  }
}

function validateField(field: unknown, path: string, variant = false): void {
  assertNamedRecord(field, `${path} must be an object with a name string.`);

  if (variant || field.widget === "object" || field.widget === "root") {
    validateFields(field.fields, `${path}.fields`);
    return;
  }

  if (field.widget !== "list") return;

  if (field.field !== undefined) validateField(field.field, `${path}.field`);
  if (field.fields !== undefined) validateFields(field.fields, `${path}.fields`);
  if (field.types !== undefined) validateFields(field.types, `${path}.types`, true);
}

function validateFields(fields: unknown, path: string, variants = false): void {
  if (!isArray(fields)) throw new Error(`${path} must be an array.`);

  validateFieldEntries(fields, path, variants);
}

function validateFieldEntries(fields: unknown[], path: string, variants = false): void {
  for (const [index, field] of fields.entries()) {
    validateField(field, `${path}[${index}]`, variants);
  }
}

type NormalizedRoot = Extract<Field, { widget: "root" }> & { fileCollection?: string };

function usesFrontMatter(collection: UnknownRecord, file?: unknown): boolean {
  const extension = typeof file === "string" ? file.split(".").pop() : collection.extension;
  const format = collection.format || extension;
  return format !== "json" && format !== "yaml" && format !== "yml" && format !== "toml";
}

const toRootField = (
  record: NamedRecord,
  context: string,
  frontMatter: boolean,
  fileCollection?: string,
): NormalizedRoot => {
  if (!isArray(record.fields)) {
    const expected = fileCollection === undefined ? "fields or files" : "fields";
    throw new Error(`${context} must have a ${expected} array.`);
  }

  validateFieldEntries(record.fields, `${context}.fields`);

  // Only the root body is stored outside the front matter.
  const fields = record.fields as Field[];

  return {
    ...record,
    name: record.name,
    fileCollection,
    widget: "root",
    fields: frontMatter ? fields.filter((field) => field.name !== "body") : fields,
  };
};

const normalizeFileEntry = (
  file: unknown,
  collection: NamedRecord,
  singleFile: boolean,
): NormalizedRoot => {
  const collectionName = collection.name;
  assertNamedRecord(file, `File in collection "${collectionName}" must have a name string.`);

  const context = `File "${file.name}" in collection "${collectionName}"`;
  return toRootField(
    file,
    context,
    !singleFile && usesFrontMatter(collection, file.file),
    collectionName,
  );
};

export const normalizeCollection = (collection: unknown, singleFile = false): NormalizedRoot[] => {
  assertNamedRecord(collection, "Collection must have a name string.");

  if (isArray(collection.files)) {
    return collection.files.map((file) => normalizeFileEntry(file, collection, singleFile));
  }

  return [
    toRootField(
      collection,
      `Collection "${collection.name}"`,
      !singleFile && usesFrontMatter(collection),
    ),
  ];
};
