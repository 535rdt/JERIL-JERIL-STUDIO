const fs = require('fs');
const zlib = require('zlib');

fs.mkdirSync('desktop/build', { recursive: true });

const W = 256;
const H = 256;
const raw = Buffer.alloc((W * 4 + 1) * H);

function setPx(x, y, r, g, b, a = 255) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const idx = y * (W * 4 + 1) + 1 + x * 4;
  raw[idx] = r;
  raw[idx + 1] = g;
  raw[idx + 2] = b;
  raw[idx + 3] = a;
}

const rad = 52;
for (let y = 0; y < H; y++) {
  raw[y * (W * 4 + 1)] = 0;
  for (let x = 0; x < W; x++) {
    const cx = Math.min(Math.max(x, rad), W - 1 - rad);
    const cy = Math.min(Math.max(y, rad), H - 1 - rad);
    const dist = Math.hypot(x - cx, y - cy);
    if (dist <= rad) {
      const t = (x + y) / (W + H);
      const r = Math.round(29 + t * 14);
      const g = Math.round(78 + t * 32);
      const b = Math.round(216 + t * 25);
      setPx(x, y, r, g, b, 255);
    }
  }
}

for (let y = 58; y < 198; y++) {
  for (let x = 52; x < 204; x++) {
    const lx = Math.min(Math.max(x, 66), 190);
    const ly = Math.min(Math.max(y, 72), 184);
    if (Math.hypot(x - lx, y - ly) <= 14) {
      setPx(x, y, 255, 255, 255, 255);
    }
  }
}

for (let y = 76; y < 164; y++) {
  for (let x = 68; x < 126; x++) {
    setPx(x, y, 15, 23, 42, 255);
  }
}
for (let y = 92; y < 148; y++) {
  for (let x = 80; x < 114; x++) {
    setPx(x, y, 59, 130, 246, 255);
  }
}
for (const [ry, rh, rw, col] of [
  [78, 12, 50, [15, 23, 42]],
  [100, 10, 44, [100, 116, 139]],
  [120, 12, 48, [37, 99, 235]],
  [144, 18, 50, [15, 23, 42]],
]) {
  for (let y = ry; y < ry + rh; y++) {
    for (let x = 138; x < 138 + rw; x++) {
      setPx(x, y, col[0], col[1], col[2], 255);
    }
  }
}
for (let y = 174; y < 184; y++) {
  for (let x = 68; x < 188; x++) {
    setPx(x, y, 37, 99, 235, 255);
  }
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const b = Buffer.alloc(8 + data.length + 4);
  b.writeUInt32BE(data.length, 0);
  b.write(type, 4, 4, 'ascii');
  data.copy(b, 8);
  b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length);
  return b;
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8;
ihdr[9] = 6;
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;
const idat = zlib.deflateSync(raw);
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', idat),
  chunk('IEND', Buffer.alloc(0)),
]);
fs.writeFileSync('desktop/build/icon.png', png);

const icoHeader = Buffer.alloc(6);
icoHeader.writeUInt16LE(0, 0);
icoHeader.writeUInt16LE(1, 2);
icoHeader.writeUInt16LE(1, 4);
const icoEntry = Buffer.alloc(16);
icoEntry[0] = 0;
icoEntry[1] = 0;
icoEntry[2] = 0;
icoEntry[3] = 0;
icoEntry.writeUInt16LE(1, 4);
icoEntry.writeUInt16LE(32, 6);
icoEntry.writeUInt32LE(png.length, 8);
icoEntry.writeUInt32LE(22, 12);
fs.writeFileSync('desktop/build/icon.ico', Buffer.concat([icoHeader, icoEntry, png]));
console.log('ICON_OK', png.length);
