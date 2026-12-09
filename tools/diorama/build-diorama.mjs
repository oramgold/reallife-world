#!/usr/bin/env node
/**
 * Build script for Method A (Full 5-Zone 2.5D Paper-Cutout Diorama World).
 *
 * Usage:
 *   node tools/diorama/build-diorama.mjs
 *
 * Looks in tools/diorama/raw/ and ~/Downloads/ for:
 *   - diorama_alley_bg.{jpg,jpeg,png}        -> alley-bg.jpg + alley-fg.png
 *   - diorama_residential_bg.{jpg,jpeg,png}  -> residential-bg.jpg + residential-fg.png
 *   - diorama_riverside_bg.{jpg,jpeg,png}    -> riverside-bg.jpg + riverside-fg.png
 *   - diorama_school_bg.{jpg,jpeg,png}       -> school-bg.jpg + school-fg.png
 *   - diorama_market_bg.{jpg,jpeg,png}       -> market-bg.jpg + market-fg.png
 *   - diorama_actors_sheet.{jpg,jpeg,png}    -> diorama-actors.png + diorama-actors.json
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";

const ROOT = process.cwd();
const RAW_DIR = path.join(ROOT, "tools", "diorama", "raw");
const OUT_DIR = path.join(ROOT, "public", "assets", "diorama");
const DOWNLOADS_DIR = path.join(os.homedir(), "Downloads");

const EXTS = [".png", ".jpg", ".jpeg", ".webp"];
const W = 1920;
const H = 1080;

/**
 * Each diorama zone's input basename and foreground occlusion polygon(s)
 * (in normalized 0..1 coordinates) cut out pixel-perfectly from the 1920x1080 background
 * so characters walking behind foreground carts/benches/poles are naturally occluded.
 */
const ZONES = [
  {
    id: "alley",
    inputBase: "diorama_alley_bg",
    // Bungeoppang cart + umbrella + right foreground fence
    fgPolygons: [
      [
        [0.66, 0.72],
        [0.72, 0.56],
        [0.83, 0.50],
        [0.92, 0.57],
        [0.98, 0.65],
        [0.99, 0.99],
        [0.72, 0.99],
        [0.65, 0.85],
      ],
    ],
  },
  {
    id: "residential",
    inputBase: "diorama_residential_bg",
    // Right-front wooden bench, red basins, and foreground bush
    fgPolygons: [
      [
        [0.67, 0.77],
        [0.79, 0.76],
        [0.99, 0.84],
        [0.99, 0.99],
        [0.67, 0.99],
      ],
    ],
  },
  {
    id: "riverside",
    inputBase: "diorama_riverside_bg",
    // Bottom-left foreground tree + streetlamp + lower bridge railing
    fgPolygons: [
      [
        [0.0, 0.56],
        [0.14, 0.60],
        [0.16, 0.92],
        [0.0, 0.99],
      ],
    ],
  },
  {
    id: "school",
    inputBase: "diorama_school_bg",
    // Bottom-right utility pole & foreground bollards
    fgPolygons: [
      [
        [0.86, 0.24],
        [0.93, 0.24],
        [0.93, 0.95],
        [0.86, 0.95],
      ],
    ],
  },
  {
    id: "market",
    inputBase: "diorama_market_bg",
    // Right bungeoppang cart + umbrella + lower-right fruit stalls
    fgPolygons: [
      [
        [0.66, 0.72],
        [0.73, 0.53],
        [0.85, 0.50],
        [0.98, 0.62],
        [0.99, 0.99],
        [0.54, 0.99],
        [0.58, 0.88],
        [0.66, 0.85],
      ],
    ],
  },
];

function findInputFile(baseName) {
  for (const dir of [RAW_DIR, DOWNLOADS_DIR]) {
    for (const ext of EXTS) {
      const candidate = path.join(dir, `${baseName}${ext}`);
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

function buildMaskSvg(polygons) {
  const polyMarkup = polygons
    .map((poly) => {
      const pts = poly
        .map(([nx, ny]) => `${Math.round(nx * W)},${Math.round(ny * H)}`)
        .join(" ");
      return `<polygon points="${pts}" fill="white"/>`;
    })
    .join("");
  return Buffer.from(
    `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${polyMarkup}</svg>`
  );
}

function isMagenta(r, g, b) {
  const rbMin = Math.min(r, b);
  const rbDiff = Math.abs(r - b);
  if (r > 180 && b > 180 && g < 120 && rbMin - g > 65) return true;
  if (r > 135 && b > 135 && g < 110 && rbMin - g > 48 && rbDiff < 85) return true;
  return false;
}

function removeMagentaBackground(rgba, width, height) {
  const total = width * height;
  const visited = new Uint8Array(total);
  const bgMask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const enqueue = (idx) => {
    if (visited[idx]) return;
    const o = idx * 4;
    if (isMagenta(rgba[o], rgba[o + 1], rgba[o + 2])) {
      visited[idx] = 1;
      bgMask[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < width; x++) {
    enqueue(x);
    enqueue((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    enqueue(y * width);
    enqueue(y * width + (width - 1));
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;
    if (x > 0) enqueue(idx - 1);
    if (x < width - 1) enqueue(idx + 1);
    if (y > 0) enqueue(idx - width);
    if (y < height - 1) enqueue(idx + width);
  }

  for (let i = 0; i < total; i++) {
    if (bgMask[i]) continue;
    const o = i * 4;
    const r = rgba[o];
    const g = rgba[o + 1];
    const b = rgba[o + 2];
    if (r > 200 && b > 200 && g < 95 && Math.min(r, b) - g > 110) {
      bgMask[i] = 1;
    }
  }

  for (let i = 0; i < total; i++) {
    if (bgMask[i]) {
      rgba[i * 4 + 3] = 0;
    }
  }

  for (let pass = 0; pass < 2; pass++) {
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * width + x;
        const o = idx * 4;
        if (rgba[o + 3] === 0) continue;

        let transparentNeighbors = 0;
        if (rgba[(idx - 1) * 4 + 3] === 0) transparentNeighbors++;
        if (rgba[(idx + 1) * 4 + 3] === 0) transparentNeighbors++;
        if (rgba[(idx - width) * 4 + 3] === 0) transparentNeighbors++;
        if (rgba[(idx + width) * 4 + 3] === 0) transparentNeighbors++;

        if (transparentNeighbors > 0) {
          const r = rgba[o];
          const g = rgba[o + 1];
          const b = rgba[o + 2];
          const magentaExcess = Math.min(r, b) - g;
          if (magentaExcess > 45 && r > 120 && b > 120) {
            rgba[o + 3] = 0;
          } else if (magentaExcess > 16) {
            const clampVal = Math.min(255, g + 14);
            rgba[o] = Math.min(r, clampVal);
            rgba[o + 2] = Math.min(b, clampVal);
          }
        }
      }
    }
  }
}

function findTrimBounds(rgba, width, height) {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = rgba[(y * width + x) * 4 + 3];
      if (a > 12) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return {
    left: minX,
    top: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}

async function buildZone(zone) {
  const inputPath = findInputFile(zone.inputBase);
  const bgOut = path.join(OUT_DIR, `${zone.id}-bg.jpg`);
  const fgOut = path.join(OUT_DIR, `${zone.id}-fg.png`);

  if (!inputPath) {
    if (fs.existsSync(bgOut)) {
      console.log(`[skip] ${zone.id}: raw not found, keeping existing ${bgOut}`);
    } else {
      console.warn(`[warn] ${zone.id}: ${zone.inputBase}.{jpg,png} not found in raw/ or Downloads/`);
    }
    return false;
  }

  const resizedPng = await sharp(inputPath)
    .resize(W, H, { fit: "cover", position: "center" })
    .ensureAlpha()
    .png()
    .toBuffer();

  await sharp(resizedPng)
    .jpeg({ quality: 92, chromaSubsampling: "4:4:4" })
    .toFile(bgOut);

  const maskSvg = buildMaskSvg(zone.fgPolygons);
  await sharp(resizedPng)
    .composite([{ input: maskSvg, blend: "dest-in" }])
    .png({ compressionLevel: 9 })
    .toFile(fgOut);

  console.log(`[ok] ${zone.id}: wrote ${zone.id}-bg.jpg + ${zone.id}-fg.png`);
  return true;
}

async function buildActors() {
  const actorsPath = findInputFile("diorama_actors_sheet");
  const atlasPngPath = path.join(OUT_DIR, "diorama-actors.png");
  const atlasJsonPath = path.join(OUT_DIR, "diorama-actors.json");

  if (!actorsPath) {
    if (fs.existsSync(atlasPngPath) && fs.existsSync(atlasJsonPath)) {
      console.log("[skip] actors: raw not found, keeping existing diorama-actors.png");
      return;
    }
    console.warn("[warn] actors: diorama_actors_sheet.{jpg,png} not found");
    return;
  }

  const sheetMeta = await sharp(actorsPath).metadata();
  const sw = sheetMeta.width;
  const sh = sheetMeta.height;
  const cellW = Math.floor(sw / 3);
  const cellH = Math.floor(sh / 2);

  const cells = [
    { key: "boy_down", col: 0, row: 0, targetH: 240 },
    { key: "boy_up", col: 1, row: 0, targetH: 240 },
    { key: "boy_left", col: 2, row: 0, targetH: 240 },
    { key: "boy_right", col: 0, row: 1, targetH: 240 },
    { key: "dog_right", col: 1, row: 1, targetH: 132 },
    { key: "dog_left", col: 2, row: 1, targetH: 132 },
  ];

  const sprites = [];
  for (const c of cells) {
    const left = c.col * cellW;
    const top = c.row * cellH;
    const w = c.col === 2 ? sw - left : cellW;
    const h = c.row === 1 ? sh - top : cellH;

    const { data, info } = await sharp(actorsPath)
      .extract({ left, top, width: w, height: h })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const rgba = Buffer.from(data);
    removeMagentaBackground(rgba, info.width, info.height);
    const bounds = findTrimBounds(rgba, info.width, info.height);
    if (!bounds) {
      throw new Error(`No foreground pixels found for ${c.key}`);
    }

    const trimmedPng = await sharp(rgba, {
      raw: { width: info.width, height: info.height, channels: 4 },
    })
      .extract(bounds)
      .resize({ height: c.targetH, fit: "contain" })
      .png({ compressionLevel: 9 })
      .toBuffer();

    const meta = await sharp(trimmedPng).metadata();
    sprites.push({
      key: c.key,
      buffer: trimmedPng,
      width: meta.width,
      height: meta.height,
    });
  }

  const pad = 8;
  const atlasW = sprites.reduce((acc, s) => acc + s.width + pad, pad);
  const atlasH = Math.max(...sprites.map((s) => s.height)) + pad * 2;

  const composites = [];
  const frames = {};
  let cursorX = pad;

  for (const s of sprites) {
    const y = atlasH - pad - s.height;
    composites.push({ input: s.buffer, left: cursorX, top: y });
    frames[s.key] = {
      frame: { x: cursorX, y, w: s.width, h: s.height },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: s.width, h: s.height },
      sourceSize: { w: s.width, h: s.height },
      pivot: { x: 0.5, y: 1.0 },
    };
    cursorX += s.width + pad;
  }

  await sharp({
    create: {
      width: atlasW,
      height: atlasH,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(composites)
    .png({ compressionLevel: 9 })
    .toFile(atlasPngPath);

  const atlasJson = {
    frames,
    meta: {
      app: "reallife-world-diorama-builder",
      version: "2.0.0",
      image: "diorama-actors.png",
      format: "RGBA8888",
      size: { w: atlasW, h: atlasH },
      scale: "1",
    },
  };
  fs.writeFileSync(atlasJsonPath, JSON.stringify(atlasJson, null, 2));
  console.log(`[ok] actors: packed 6 sprites -> diorama-actors.png (${atlasW}x${atlasH})`);
}

async function main() {
  fs.mkdirSync(RAW_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  let builtCount = 0;
  for (const zone of ZONES) {
    if (await buildZone(zone)) builtCount++;
  }
  await buildActors();
  console.log(`Done! Built/updated ${builtCount}/${ZONES.length} diorama zones.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
