#!/usr/bin/env node
/**
 * Build script for Full Paper-Cutout Diorama World (5 Outdoor Zones + 3 Cutaway Interiors + 12 Actors/NPCs/Pets).
 *
 * Usage:
 *   node tools/diorama/build-diorama.mjs
 *
 * Looks in tools/diorama/raw/ and ~/Downloads/ for:
 *   Outdoor Zones:
 *     - diorama_alley_bg.{jpg,jpeg,png}        -> alley-bg.jpg + alley-fg.png
 *     - diorama_residential_bg.{jpg,jpeg,png}  -> residential-bg.jpg + residential-fg.png
 *     - diorama_riverside_bg.{jpg,jpeg,png}    -> riverside-bg.jpg + riverside-fg.png
 *     - diorama_school_bg.{jpg,jpeg,png}       -> school-bg.jpg + school-fg.png
 *     - diorama_market_bg.{jpg,jpeg,png}       -> market-bg.jpg + market-fg.png
 *   Indoor Cutaway Rooms:
 *     - diorama_room_home.{jpg,jpeg,png}       -> room-home-bg.jpg
 *     - diorama_room_cafe.{jpg,jpeg,png}       -> room-cafe-bg.jpg
 *     - diorama_room_workshop.{jpg,jpeg,png}   -> room-workshop-bg.jpg
 *   2D Paper-Cutout Character / NPC / Pet Sheets:
 *     - diorama_actors_sheet.{jpg,jpeg,png}    -> boy_down/up/left/right + dog_right/left
 *     - diorama_npcs_sheet.{jpg,jpeg,png}      -> npc_grandma/baker/chef/craftsman + cat_right/left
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

const ZONES = [
  {
    id: "alley",
    inputBase: "diorama_alley_bg",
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

const ROOMS = [
  { id: "room-home", inputBase: "diorama_room_home" },
  { id: "room-cafe", inputBase: "diorama_room_cafe" },
  { id: "room-workshop", inputBase: "diorama_room_workshop" },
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

async function sliceSheet2x3(sheetPath, cells) {
  const sheetMeta = await sharp(sheetPath).metadata();
  const sw = sheetMeta.width;
  const sh = sheetMeta.height;
  const cellW = Math.floor(sw / 3);
  const cellH = Math.floor(sh / 2);

  const results = [];
  for (const c of cells) {
    const left = c.col * cellW;
    const top = c.row * cellH;
    const w = c.col === 2 ? sw - left : cellW;
    const h = c.row === 1 ? sh - top : cellH;

    const { data, info } = await sharp(sheetPath)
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
    results.push({
      key: c.key,
      buffer: trimmedPng,
      width: meta.width,
      height: meta.height,
    });
  }
  return results;
}

async function buildZone(zone) {
  const inputPath = findInputFile(zone.inputBase);
  const bgOut = path.join(OUT_DIR, `${zone.id}-bg.jpg`);
  const fgOut = path.join(OUT_DIR, `${zone.id}-fg.png`);

  if (!inputPath) {
    if (fs.existsSync(bgOut)) {
      console.log(`[skip] ${zone.id}: raw not found, keeping existing ${bgOut}`);
    } else {
      console.warn(`[warn] ${zone.id}: ${zone.inputBase}.{jpg,png} not found`);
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

  console.log(`[ok] zone ${zone.id}: wrote ${zone.id}-bg.jpg + ${zone.id}-fg.png`);
  return true;
}

async function buildRoom(room) {
  const inputPath = findInputFile(room.inputBase);
  const bgOut = path.join(OUT_DIR, `${room.id}-bg.jpg`);

  if (!inputPath) {
    if (fs.existsSync(bgOut)) {
      console.log(`[skip] ${room.id}: raw not found, keeping existing ${bgOut}`);
    } else {
      console.warn(`[warn] ${room.id}: ${room.inputBase}.{jpg,png} not found`);
    }
    return false;
  }

  await sharp(inputPath)
    .resize(W, H, { fit: "cover", position: "center" })
    .jpeg({ quality: 92, chromaSubsampling: "4:4:4" })
    .toFile(bgOut);

  console.log(`[ok] room ${room.id}: wrote ${room.id}-bg.jpg`);
  return true;
}

async function buildActors() {
  const actorsPath = findInputFile("diorama_actors_sheet");
  const npcsPath = findInputFile("diorama_npcs_sheet");
  const atlasPngPath = path.join(OUT_DIR, "diorama-actors.png");
  const atlasJsonPath = path.join(OUT_DIR, "diorama-actors.json");

  if (!actorsPath) {
    if (fs.existsSync(atlasPngPath) && fs.existsSync(atlasJsonPath)) {
      console.log("[skip] actors: diorama_actors_sheet not found, keeping existing atlas");
      return;
    }
    console.warn("[warn] actors: diorama_actors_sheet.{jpg,png} not found");
    return;
  }

  const sprites = await sliceSheet2x3(actorsPath, [
    { key: "boy_down", col: 0, row: 0, targetH: 240 },
    { key: "boy_up", col: 1, row: 0, targetH: 240 },
    { key: "boy_left", col: 2, row: 0, targetH: 240 },
    { key: "boy_right", col: 0, row: 1, targetH: 240 },
    { key: "dog_right", col: 1, row: 1, targetH: 132 },
    { key: "dog_left", col: 2, row: 1, targetH: 132 },
  ]);

  if (npcsPath) {
    const npcSprites = await sliceSheet2x3(npcsPath, [
      { key: "npc_grandma", col: 0, row: 0, targetH: 248 },
      { key: "npc_baker", col: 1, row: 0, targetH: 248 },
      { key: "npc_chef", col: 2, row: 0, targetH: 248 },
      { key: "npc_craftsman", col: 0, row: 1, targetH: 248 },
      { key: "cat_right", col: 1, row: 1, targetH: 126 },
      { key: "cat_left", col: 2, row: 1, targetH: 126 },
    ]);
    sprites.push(...npcSprites);
  } else {
    console.warn("[warn] npcs: diorama_npcs_sheet.{jpg,png} not found (skipping NPCs & cat)");
  }

  // Pack into 2 clean rows to stay well under 2048px GPU width
  const pad = 8;
  const row1 = sprites.slice(0, 6);
  const row2 = sprites.slice(6);

  const row1W = row1.reduce((acc, s) => acc + s.width + pad, pad);
  const row1H = row1.length ? Math.max(...row1.map((s) => s.height)) : 0;
  const row2W = row2.reduce((acc, s) => acc + s.width + pad, pad);
  const row2H = row2.length ? Math.max(...row2.map((s) => s.height)) : 0;

  const atlasW = Math.max(row1W, row2W);
  const atlasH = pad + row1H + (row2.length ? pad + row2H : 0) + pad;

  const composites = [];
  const frames = {};

  const packRow = (items, baseY, rowH) => {
    let cursorX = pad;
    for (const s of items) {
      const y = baseY + (rowH - s.height);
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
  };

  packRow(row1, pad, row1H);
  if (row2.length) {
    packRow(row2, pad + row1H + pad, row2H);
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
      version: "3.0.0",
      image: "diorama-actors.png",
      format: "RGBA8888",
      size: { w: atlasW, h: atlasH },
      scale: "1",
    },
  };
  fs.writeFileSync(atlasJsonPath, JSON.stringify(atlasJson, null, 2));
  console.log(`[ok] actors: packed ${sprites.length} sprites -> diorama-actors.png (${atlasW}x${atlasH})`);
}

async function main() {
  fs.mkdirSync(RAW_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  let builtZones = 0;
  for (const z of ZONES) {
    if (await buildZone(z)) builtZones++;
  }
  let builtRooms = 0;
  for (const r of ROOMS) {
    if (await buildRoom(r)) builtRooms++;
  }
  await buildActors();
  console.log(
    `Done! Built ${builtZones}/${ZONES.length} outdoor zones & ${builtRooms}/${ROOMS.length} interior rooms.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
