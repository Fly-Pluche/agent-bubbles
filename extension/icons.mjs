// Pure Node zero-dependency RGBA PNG generator for crisp extension toolbar icons.
import { deflateSync } from 'node:zlib';

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const kind = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([kind, data])), 0);
  return Buffer.concat([len, kind, data, crc]);
}

function clamp(v, low = 0, high = 1) {
  return Math.max(low, Math.min(high, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function roundedRectSdf(px, py, cx, cy, hx, hy, r) {
  const qx = Math.abs(px - cx) - hx + r;
  const qy = Math.abs(py - cy) - hy + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function samplePixel(nx, ny) {
  // Squircle container
  const bgSdf = roundedRectSdf(nx, ny, 0.5, 0.5, 0.44, 0.44, 0.22);
  const bgAlpha = 1 - smoothstep(-0.025, 0.025, bgSdf);
  if (bgAlpha <= 0.001) return [0, 0, 0, 0];

  // Rich indigo-violet gradient with cool sky glow at top-right
  const grad = clamp(0.65 * nx + 0.55 * ny);
  let r = 79 + (124 - 79) * grad;
  let g = 70 + (58 - 70) * grad;
  let b = 229 + (237 - 229) * grad;

  const glow = Math.exp(-((nx - 0.8) ** 2 + (ny - 0.18) ** 2) * 5.2);
  r = r + (108 - r) * glow * 0.55;
  g = g + (212 - g) * glow * 0.55;
  b = b + (255 - b) * glow * 0.55;

  // Speech bubble body + small lower-left tail
  const bodySdf = roundedRectSdf(nx, ny, 0.5, 0.47, 0.27, 0.21, 0.14);
  const tailDist = Math.hypot((nx - 0.31) * 1.15, (ny - 0.71) * 1.1) - 0.075;
  const bubbleSdf = Math.min(bodySdf, tailDist);
  const bubbleMask = 1 - smoothstep(-0.022, 0.022, bubbleSdf);

  if (bubbleMask > 0) {
    r = r + (255 - r) * bubbleMask * 0.96;
    g = g + (255 - g) * bubbleMask * 0.96;
    b = b + (255 - b) * bubbleMask * 0.96;
  }

  // Three colorful accent dots inside the bubble
  const dots = [
    [0.37, 0.47, 91, 108, 255],
    [0.50, 0.47, 168, 85, 247],
    [0.63, 0.47, 16, 185, 129],
  ];
  for (const [dx, dy, dr, dg, db] of dots) {
    const d = Math.hypot(nx - dx, ny - dy) - 0.048;
    const dotMask = (1 - smoothstep(-0.018, 0.018, d)) * bubbleMask;
    if (dotMask > 0) {
      r = r + (dr - r) * dotMask;
      g = g + (dg - g) * dotMask;
      b = b + (db - b) * dotMask;
    }
  }

  return [Math.round(r), Math.round(g), Math.round(b), Math.round(bgAlpha * 255)];
}

export function renderIconPng(size) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    const row = y * stride;
    raw[row] = 0; // filter type: None
    for (let x = 0; x < size; x++) {
      // 2x2 supersampling for crisp edges even at 16x16
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (const oy of [0.25, 0.75]) {
        for (const ox of [0.25, 0.75]) {
          const [pr, pg, pb, pa] = samplePixel((x + ox) / size, (y + oy) / size);
          sr += pr * pa;
          sg += pg * pa;
          sb += pb * pa;
          sa += pa;
        }
      }
      const offset = row + 1 + x * 4;
      if (sa > 0) {
        raw[offset] = Math.round(sr / sa);
        raw[offset + 1] = Math.round(sg / sa);
        raw[offset + 2] = Math.round(sb / sa);
        raw[offset + 3] = Math.round(sa / 4);
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
