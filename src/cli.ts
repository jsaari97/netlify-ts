import yargs from "yargs/yargs";
import { hideBin } from "yargs/helpers";
import { DEFAULT_DELIMITER, DEFAULT_LABEL, OUTPUT_FILENAME } from "./constants.js";
import { generateTypes } from "./generate.js";
import { loadConfig } from "./input.js";
import { outputFile } from "./output.js";
import { formatErrorMessage } from "./terminal.js";
import type { NetlifyTsOptions } from "./types.js";

const generateFile = (input: string, output: string, options: NetlifyTsOptions) => {
  try {
    const config = loadConfig(input);
    const types = generateTypes(config, options);

    outputFile(output, types, input);

    console.log("Generated TypeScript types.");
  } catch (error) {
    console.error(formatErrorMessage(error));
    process.exitCode = 1;
  }
};

export const run = (): void => {
  yargs(hideBin(process.argv))
    .command(
      "* <input> [output]",
      "Generate TypeScript types from a CMS configuration",
      (args) =>
        args
          .positional("input", { type: "string", demandOption: true })
          .positional("output", { type: "string", default: OUTPUT_FILENAME })
          .option("label", {
            type: "boolean",
            default: DEFAULT_LABEL,
            describe: "Use label_singular or label for interface names",
          })
          .option("capitalize", {
            type: "boolean",
            default: false,
            describe: "Capitalize type names",
          })
          .option("delimiter", {
            type: "string",
            default: DEFAULT_DELIMITER,
            describe: "Separate parts of a type name, as in Posts_Author",
          }),
      ({ input, output, label, capitalize, delimiter }) =>
        generateFile(input, output, { label, capitalize, delimiter }),
    )
    .parseSync();
};
