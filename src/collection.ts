import type { Field } from "./types.js";

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isArray = (value: unknown): value is unknown[] => Array.isArray(value);

const nameOf = (record: UnknownRecord): string | undefined =>
  typeof record.name === "string" ? record.name : undefined;

function validateField(field: unknown, path: string, variant = false): void {
  if (!isRecord(field) || nameOf(field) === undefined) {
    throw new Error(`${path} must be an object with a name string.`);
  }

  if (variant || field.widget === "object" || field.widget === "root") {
    validateFields(field.fields, `${path}.fields`);
  } else if (field.widget === "list") {
    if (field.field !== undefined) validateField(field.field, `${path}.field`);
    if (field.fields !== undefined) validateFields(field.fields, `${path}.fields`);
    if (field.types !== undefined) validateFields(field.types, `${path}.types`, true);
  }
}

function validateFields(fields: unknown, path: string, variants = false): void {
  if (!isArray(fields)) throw new Error(`${path} must be an array.`);
  for (const [index, field] of fields.entries()) {
    validateField(field, `${path}[${index}]`, variants);
  }
}

const toRootField = (record: UnknownRecord, name: string, context: string): Field => {
  if (!isArray(record.fields)) throw new Error(`${context} must have a fields array.`);
  validateFields(record.fields, `${context}.fields`);
  // Widget-specific options are interpreted by the resolver.
  return { ...record, name, widget: "root", fields: record.fields as Field[] };
};

const normalizeFileEntry = (file: unknown, collectionName: string): Field => {
  const fileName = isRecord(file) ? nameOf(file) : undefined;
  if (!isRecord(file) || fileName === undefined) {
    throw new Error(`File in collection "${collectionName}" must have a name string.`);
  }

  return toRootField(file, fileName, `File "${fileName}" in collection "${collectionName}"`);
};

export const normalizeCollection = (collection: unknown): Field[] => {
  const record = isRecord(collection) ? collection : {};
  const collectionName = nameOf(record);
  if (collectionName === undefined) {
    throw new Error("Collection must have a name string.");
  }

  if (isArray(record.files)) {
    return record.files.map((file) => normalizeFileEntry(file, collectionName));
  }

  if (!isArray(record.fields)) {
    throw new Error(`Collection "${collectionName}" must have a fields or files array.`);
  }

  return [toRootField(record, collectionName, `Collection "${collectionName}"`)];
};
