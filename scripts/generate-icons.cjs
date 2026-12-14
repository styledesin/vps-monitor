const fs = require("fs");
const zlib = require("zlib");
const path = require("path");

const dir = path.join(__dirname, "..", "src-tauri", "icons");
fs.mkdirSync(dir, { recursive: true });

const table = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  table[n] = c;
}
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = (c >>> 8) ^ table[(c ^ buf[i]) & 255];
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const tb = Buffer.from(type, "ascii");
  const cb = Buffer.alloc(4);
  cb.writeUInt32BE(crc32(Buffer.concat([tb, data])), 0);
  return Buffer.concat([len, tb, data, cb]);
}
function makePng(size) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  const r = size * 0.22;
  for (let y = 0; y < size; y++) {
    const rs = y * (1 + size * 4);
    raw[rs] = 0;
    for (let x = 0; x < size; x++) {
      const i = rs + 1 + x * 4;
      const dx = Math.max(0, Math.max(r - x, x - (size - 1 - r)));
      const dy = Math.max(0, Math.max(r - y, y - (size - 1 - r)));
      if (dx * dx + dy * dy > r * r) continue;
      const nx = x / size;
      const ny = y / size;
      const pulse =
        (nx > 0.18 && nx < 0.34 && Math.abs(ny - 0.55) < 0.05) ||
        (nx >= 0.32 && nx < 0.44 && Math.abs(ny - (0.55 - (nx - 0.32) * 2.2)) < 0.06) ||
        (nx >= 0.42 && nx < 0.56 && Math.abs(ny - (0.29 + (nx - 0.42) * 3.2)) < 0.06) ||
        (nx >= 0.54 && nx < 0.66 && Math.abs(ny - (0.74 - (nx - 0.54) * 1.6)) < 0.06) ||
        (nx >= 0.64 && nx < 0.82 && Math.abs(ny - 0.55) < 0.05);
      if (pulse) {
        raw[i] = 255; raw[i + 1] = 255; raw[i + 2] = 255; raw[i + 3] = 255;
      } else {
        raw[i] = 103; raw[i + 1] = 61; raw[i + 2] = 230; raw[i + 3] = 255;
      }
    }
  }
  const ih = Buffer.alloc(13);
  ih.writeUInt32BE(size, 0);
  ih.writeUInt32BE(size, 4);
  ih[8] = 8;
  ih[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ih),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const p256 = makePng(256);
fs.writeFileSync(path.join(dir, "32x32.png"), makePng(32));
fs.writeFileSync(path.join(dir, "128x128.png"), makePng(128));
fs.writeFileSync(path.join(dir, "icon.png"), p256);

const h = Buffer.alloc(6);
h.writeUInt16LE(1, 2);
h.writeUInt16LE(1, 4);
const e = Buffer.alloc(16);
e.writeUInt16LE(1, 4);
e.writeUInt16LE(32, 6);
e.writeUInt32LE(p256.length, 8);
e.writeUInt32LE(22, 12);
fs.writeFileSync(path.join(dir, "icon.ico"), Buffer.concat([h, e, p256]));
console.log("Icons generated in", dir);
