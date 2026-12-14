import { readFileSync } from "node:fs";

const file = process.argv[2];
if (!file) throw new Error("Supply the Windows executable to scan.");
const bytes = readFileSync(file);
const root = process.cwd();
const prefixes = [root, process.env.USERPROFILE, process.env.CARGO_HOME, process.env.RUSTUP_HOME]
  .filter(Boolean)
  .map((value) => value.replaceAll("\\", "/").toLowerCase());
const encodings = [bytes.toString("latin1"), bytes.toString("utf16le"), bytes.subarray(1).toString("utf16le")];
const matches = encodings.reduce((total, contents) => {
  const normalized = contents.replaceAll("\\", "/").toLowerCase();
  return total + prefixes.filter((prefix) => normalized.includes(prefix)).length;
}, 0);
if (matches > 0) {
  console.error("The executable contains local build or user profile paths.");
  process.exitCode = 1;
} else {
  console.log("PASS: No current workspace or user profile path prefixes in the executable.");
}