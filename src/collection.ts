import type { Field } from "./types.js";

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null;

const isArray = (value: unknown): value is unknown[] => Array.isArray(value);

const nameOf = (record: UnknownRecord): string | undefined =>
  typeof record.name === "string" ? record.name : undefined;

// Field entries come from parsed YAML and are only shape-checked at the array level.
const fieldsOf = (record: UnknownRecord): Field[] | undefined =>
  Array.isArray(record.fields) ? (record.fields as Field[]) : undefined;

const toRootField = (record: UnknownRecord, name: string, fields: Field[]): Field => ({
  ...record,
  name,
  widget: "root",
  fields,
});

const pullFile = (file: unknown, collectionName: string | undefined): Field => {
  const record = isRecord(file) ? file : undefined;
  const fields = record ? fieldsOf(record) : undefined;

  if (!record || !fields) {
    const fileName = record ? nameOf(record) : undefined;
    throw new Error(
      `File "${fileName}" in collection "${collectionName}" must have a fields array.`,
    );
  }

  const fileName = nameOf(record);
  if (fileName === undefined) {
    throw new Error(`File in collection "${collectionName}" must have a name string.`);
  }

  return toRootField(record, fileName, fields);
};

export const pullCollection = (collection: unknown): Field[] => {
  const record = isRecord(collection) ? collection : {};
  const collectionName = nameOf(record);
  const files = record.files;

  if (isArray(files)) {
    return files.map((file) => pullFile(file, collectionName));
  }

  const fields = fieldsOf(record);
  if (!fields) {
    throw new Error(`Collection "${collectionName}" must have a fields or files array.`);
  }

  if (collectionName === undefined) {
    throw new Error("Collection must have a name string.");
  }

  return [toRootField(record, collectionName, fields)];
};
