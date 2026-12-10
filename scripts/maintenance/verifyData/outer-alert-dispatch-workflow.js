/**
 * verify-outer-alert-dispatch.js の (b) が読む .github/workflows の yml の本文（コードではない）。無ければ空の文字
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WORKFLOWS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../.github/workflows");

export const readWorkflow = (name) => {
  const file = path.join(WORKFLOWS, name);
  return name && fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
};
