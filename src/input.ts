import { CORE_SCHEMA, load, mergeTag } from "js-yaml";
import fs from "fs";
import path from "path";
import type { NetlifyCMSConfig } from "./types.js";

const schema = CORE_SCHEMA.withTags(mergeTag);

export const loadConfig = (config: string | NetlifyCMSConfig): NetlifyCMSConfig => {
  const data = typeof config === "string" ? loadConfigFile(config) : config;

  if (!Array.isArray(data?.collections)) {
    throw new Error(
      "Failed loading collections from config. The value of collections must be an array.",
    );
  }

  return data;
};

const loadConfigFile = (fileName: string): NetlifyCMSConfig => {
  if (!path.extname(fileName).match(/\.ya?ml$/)) {
    throw new Error("Invalid filetype, must be an yaml file");
  }

  const file = fs.readFileSync(path.resolve(process.cwd(), fileName), "utf8");

  return load(file, { schema }) as NetlifyCMSConfig;
};
