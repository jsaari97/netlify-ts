import { CORE_SCHEMA, load, mergeTag } from "js-yaml";
import fs from "fs";
import path from "path";
import type { NetlifyCMSConfig } from "./types.js";

const schema = CORE_SCHEMA.withTags(mergeTag);

const MAX_CONFIG_NODES = 100_000;
const MAX_CONFIG_DEPTH = 256;

interface PendingNode {
  value: unknown;
  depth: number;
  leaving: boolean;
}

const validateConfigGraph = (root: unknown): void => {
  const active = new WeakSet<object>();
  const stack: PendingNode[] = [{ value: root, depth: 0, leaving: false }];
  let nodes = 0;

  while (stack.length > 0) {
    const { value, depth, leaving } = stack.pop()!;

    if (leaving) {
      active.delete(value as object);
      continue;
    }

    if (++nodes > MAX_CONFIG_NODES) {
      throw new Error(
        "Config expands to too many nodes. Remove aliases or simplify the configuration.",
      );
    }

    if (value === null || typeof value !== "object") continue;

    if (active.has(value)) {
      throw new Error("Config contains circular references.");
    }

    if (depth > MAX_CONFIG_DEPTH) {
      throw new Error("Config is nested too deeply.");
    }

    active.add(value);
    stack.push({ value, depth, leaving: true });

    const children = Array.isArray(value) ? value : Object.values(value);
    for (let index = children.length - 1; index >= 0; index--) {
      stack.push({ value: children[index], depth: depth + 1, leaving: false });
    }
  }
};

export const loadConfig = (config: string | NetlifyCMSConfig): NetlifyCMSConfig => {
  const data = typeof config === "string" ? loadConfigFile(config) : config;

  if (!Array.isArray(data?.collections)) {
    throw new Error(
      "Failed loading collections from config. The value of collections must be an array.",
    );
  }

  validateConfigGraph(data);

  return data;
};

const loadConfigFile = (fileName: string): NetlifyCMSConfig => {
  if (!path.extname(fileName).match(/\.ya?ml$/)) {
    throw new Error("Invalid filetype, must be an yaml file");
  }

  const file = fs.readFileSync(path.resolve(process.cwd(), fileName), "utf8");

  return load(file, { schema }) as NetlifyCMSConfig;
};
