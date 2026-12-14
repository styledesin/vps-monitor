import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const metadata = JSON.parse(execFileSync("cargo", [
  "metadata", "--locked", "--format-version", "1",
  "--filter-platform", "x86_64-pc-windows-msvc", "--manifest-path", "src-tauri/Cargo.toml",
], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }));
const npm = JSON.parse(readFileSync("package-lock.json", "utf8"));
const titles = [];
const texts = new Map();
const omissions = [];
const upstream = {
  "alloc-stdlib": "alloc-stdlib.txt",
  selectors: "selectors.txt",
  "victory-vendor": "victory-vendor.txt",
  "webview2-com": "webview2.txt",
  "webview2-com-macros": "webview2-macros.txt",
  "webview2-com-sys": "webview2.txt",
};
const noticeName = /^(?:licen[cs]e|copying|notice|copyright|unlicense)(?:[._-]|$)/i;

function collect(name, version, license, folder, source, additionalLicense) {
  const files = readdirSync(folder, { withFileTypes: true })
    .filter((file) => file.isFile() && noticeName.test(file.name))
    .map((file) => file.name);
  if (additionalLicense && !files.includes(additionalLicense)) files.push(additionalLicense);
  if (name === "victory-vendor") {
    for (const file of readdirSync(path.join(folder, "lib-vendor"), { recursive: true })) {
      if (noticeName.test(path.basename(file))) files.push(path.join("lib-vendor", file));
    }
  }
  const fallback = upstream[name];
  const records = files.map((file) => ({ file, diskPath: path.join(folder, file) }));
  if (fallback) records.push({ file: fallback, diskPath: path.join("third-party", fallback) });
  if (!records.length) {
    omissions.push(name + " " + version);
  }
  const entries = records.sort((a, b) => a.file.localeCompare(b.file)).map(({file, diskPath}) => {
    const contents = readFileSync(diskPath, "utf8").replace(/\r\n/g, "\n").trimEnd();
    const digest = createHash("sha256").update(contents).digest("hex").slice(0, 12);
    texts.set(digest, contents);
    return file + " [" + digest + "]";
  });
  titles.push(name + " " + version + " | " + (license || "See upstream") + "\n  " +
    source + "\n  " + (entries.join(", ") || "License text is available in the upstream source package."));
}

for (const entry of metadata.packages) {
  if (!entry.source) continue;
  collect(entry.name, entry.version, entry.license, path.dirname(entry.manifest_path),
    "https://crates.io/api/v1/crates/" + entry.name + "/" + entry.version + "/download", entry.license_file);
}

for (const [folder, entry] of Object.entries(npm.packages)) {
  if (!folder || entry.dev || !existsSync(path.join(folder, "package.json"))) continue;
  const manifest = JSON.parse(readFileSync(path.join(folder, "package.json"), "utf8"));
  collect(manifest.name, manifest.version, manifest.license ?? entry.license, folder, entry.resolved);
}

writeFileSync("THIRD_PARTY_LICENSES.txt", [
  "VPS Monitor third-party notices for the Windows x64 build",
  "Includes Rust build dependencies and installed npm production dependencies.",
  "Exact source archives are listed for components governed by source availability terms.",
  "", ...titles.sort((a, b) => a.localeCompare(b)), "",
  ...[...texts.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([digest, body]) => "[" + digest + "]\n" + body + "\n"),
].join("\n\n") + "\n");
console.log(titles.length + " packages, " + texts.size + " unique text files.");
if (omissions.length) console.log("Upstream notice text requires review for " + omissions.join(", "));