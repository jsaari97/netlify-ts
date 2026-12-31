import { execFileSync } from "node:child_process";
import path from "node:path";

export default function buildPackage() {
  execFileSync("npm", ["run", "build"], {
    cwd: path.resolve(import.meta.dirname, "../.."),
    stdio: "inherit",
  });
}
