import { dump } from "js-yaml";
import { expect } from "vitest";
import { writeFileSync } from "node:fs";
import path from "node:path";
import type { NetlifyCMSConfig } from "../types.js";
import createNetlifyTypes from "../index.js";
import { checkTypes, createWorkdir } from "./integration.js";

export function equivalentTypes(workdir: string, config: NetlifyCMSConfig) {
  const file = path.join(workdir, "config.yml");
  writeFileSync(file, dump(config));

  const output = createNetlifyTypes(config);

  expect(createNetlifyTypes(file)).toBe(output);

  return output;
}

export function compileConfig(config: NetlifyCMSConfig, assignments: string) {
  const workdir = createWorkdir();
  const output = equivalentTypes(workdir, config);

  writeFileSync(path.join(workdir, "types.ts"), output + assignments);
  checkTypes(workdir);

  return output;
}
