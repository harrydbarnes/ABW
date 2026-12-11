import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Script } from "node:vm";
import { minifySync } from "rolldown/utils";

function pack(name) {
  const source = readFileSync(new URL("../src-tauri/src/" + name, import.meta.url), "utf8");
  // Preserve the native insertion point and avoid folding Wrike feature checks.
  const { code, errors } = minifySync(name, source, { compress: false });
  if (errors?.length) throw new Error(String(errors[0]));
  console.log(name, Buffer.byteLength(source), "->", Buffer.byteLength(code), "bytes");
  return code;
}

const shell = pack("wrike-injected.js");
const po = pack("task-po.js");
for (const token of ["__ABW_TASK_PO__", "__ABW_AUTO_DOWNLOAD__", "__ABW_SPELL_CHECK_ENABLED__"]) {
  if (shell.split(token).length !== 2) throw new Error("Invalid placeholder " + token);
}
for (const popup of [true, false]) {
  for (const spell of [true, false]) {
    new Script(shell.replace("__ABW_TASK_PO__", () => popup ? "" : po)
      .replace("__ABW_AUTO_DOWNLOAD__", String(popup))
      .replace("__ABW_SPELL_CHECK_ENABLED__", String(spell)));
  }
}
if (process.argv[2]) {
  writeFileSync(join(process.argv[2], "wrike-injected.js"), shell);
  writeFileSync(join(process.argv[2], "task-po.js"), po);
}
