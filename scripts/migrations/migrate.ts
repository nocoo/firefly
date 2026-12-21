#!/usr/bin/env bun
import { applyAll, status } from "./runner.ts";

const args = process.argv.slice(2);
const command = args.find((a) => !a.startsWith("--")) ?? "up";
const targetIdx = args.indexOf("--target");
const target = targetIdx >= 0 ? args[targetIdx + 1] : "prod";

if (target !== "prod" && target !== "local") {
  console.error(`Invalid target: "${target}". Use one of: prod, local`);
  process.exit(1);
}

if (command === "status") {
  await status(target);
} else if (command === "up") {
  const result = await applyAll(target);
  if (result.warnings.length) {
    console.warn(`\n⚠️  ${result.warnings.length} warning(s):`);
    for (const w of result.warnings) console.warn(`   ${w}`);
  }
  console.log(`\n✓ ${result.applied.length} applied, ${result.skipped.length} skipped`);
} else {
  console.error(`Unknown command: "${command}". Use "up" or "status".`);
  process.exit(1);
}
