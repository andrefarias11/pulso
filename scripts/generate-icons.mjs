/**
 * Gera os ícones do PWA sem depender de bibliotecas gráficas.
 *
 * Desenha um fundo escuro com brilho radial e a linha de pulso em ciano,
 * rasterizando os segmentos de reta com anti-aliasing por distância.
 *
 * Uso: node scripts/generate-icons.mjs
 */

import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "public", "icons");

/* ---------------------------- PNG encoder ---------------------------- */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filtro "none"
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }

  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/* ------------------------------- Desenho ------------------------------ */

const BG = [5, 7, 10];
const CYAN = [56, 189, 248];
const GREEN = [52, 211, 153];

function mix(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

/** Distância de um ponto ao segmento. */
function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}

function drawIcon(size, { maskable = false } = {}) {
  const buf = Buffer.alloc(size * size * 4);
  const pad = maskable ? size * 0.16 : size * 0.04;
  const w = size - pad * 2;

  // Pontos do pulso em coordenadas relativas (0..1), formato de ECG.
  const pts = [
    [0.0, 0.52],
    [0.2, 0.52],
    [0.29, 0.3],
    [0.4, 0.78],
    [0.5, 0.36],
    [0.58, 0.58],
    [0.68, 0.52],
    [1.0, 0.52],
  ].map(([x, y]) => [pad + x * w, pad + y * w]);

  const thickness = Math.max(2, size * 0.052);
  const radius = maskable ? 0 : size * 0.225;
  const cx = size / 2;
  const cy = size / 2;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;

      // Brilho radial de fundo.
      const d = Math.hypot(x - cx, y - cy) / (size / 2);
      let color = mix(BG, [12, 26, 38], Math.max(0, 1 - d) * 0.9);

      // Linha do pulso.
      let minDist = Infinity;
      for (let s = 0; s < pts.length - 1; s += 1) {
        const [x1, y1] = pts[s];
        const [x2, y2] = pts[s + 1];
        minDist = Math.min(minDist, distToSegment(x, y, x1, y1, x2, y2));
      }
      const edge = thickness / 2;
      if (minDist <= edge + 1) {
        const alpha = Math.max(0, Math.min(1, edge + 1 - minDist));
        const lineColor = mix(GREEN, CYAN, x / size);
        color = mix(color, lineColor, alpha);
      }

      // Máscara de cantos arredondados (ícones não-maskable).
      let alphaOut = 255;
      if (radius > 0) {
        const rx = Math.max(radius - x, x - (size - radius), 0);
        const ry = Math.max(radius - y, y - (size - radius), 0);
        const dd = Math.hypot(rx, ry);
        if (dd > radius) alphaOut = 0;
        else if (dd > radius - 1.5) alphaOut = Math.round(255 * (radius - dd) / 1.5);
      }

      buf[i] = Math.round(color[0]);
      buf[i + 1] = Math.round(color[1]);
      buf[i + 2] = Math.round(color[2]);
      buf[i + 3] = alphaOut;
    }
  }

  return encodePng(size, size, buf);
}

mkdirSync(OUT, { recursive: true });

const targets = [
  { name: "icon-192.png", size: 192, maskable: false },
  { name: "icon-512.png", size: 512, maskable: false },
  { name: "icon-maskable-512.png", size: 512, maskable: true },
  { name: "apple-touch-icon.png", size: 180, maskable: false },
];

for (const target of targets) {
  const png = drawIcon(target.size, { maskable: target.maskable });
  writeFileSync(join(OUT, target.name), png);
  console.log(`✓ ${target.name} (${png.length} bytes)`);
}
