#!/usr/bin/env node
/**
 * Reallife World — Dongne Asset Pipeline
 * CLI flags:
 *   --sync-palette   Syncs 16-color paletteHex in asset-catalog.json from docs/ART-BIBLE.md Section 4
 *
 * Features:
 * - Auto-normalizes any .png-named JPEG files in tools/assets/raw/ into genuine PNGs
 * - Procedural ground tiles:
 *     - tile_asphalt_road: 144x144 #D8CDBB + periodic paper-fiber noise, 0 edge brightness diff
 *     - tile_dirt_playground: 144x144 warm sand (#EAD2B0) + periodic sand-grain noise, 0 edge brightness diff
 * - Full-bleed 1x1 seamless tiles with edge illumination leveling & cosine wrap
 * - Adaptive magenta-gutter splitting, 3-pass despill & 1px speck cleanup
 * - Height-based scaling for characters (1x1.5t = 216px) and tall props with scaleBy: "height" (e.g. prop_utility_pole 1x4t = 576px)
 * - 3x3 inner straight-line boundary detection in QA seam scoring
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');

const CATALOG_PATH = path.join(__dirname, 'asset-catalog.json');
const ART_BIBLE_PATH = path.join(REPO_ROOT, 'docs/ART-BIBLE.md');
const RAW_DIR = path.join(__dirname, 'raw');
const OUT_DIR = path.join(__dirname, 'out');
const PUBLIC_DONGNE_DIR = path.join(REPO_ROOT, 'public/assets/dongne');

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

// Perceptually weighted RGB distance ("redmean" approximation)
function colorDistance(r1, g1, b1, r2, g2, b2) {
  const rMean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(
    ((512 + rMean) * dr * dr) / 256 +
      4 * dg * dg +
      ((767 - rMean) * db * db) / 256
  );
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function isStrongMagenta(r, g, b) {
  const magentaExcess = Math.min(r, b) - g;
  const rbDiff = Math.abs(r - b);
  return magentaExcess >= 68 && rbDiff <= 80 && r >= 130 && b >= 130;
}

/**
 * Sync paletteHex in asset-catalog.json from docs/ART-BIBLE.md Section 4 table.
 */
async function syncPaletteFromArtBible(catalog) {
  const md = await fs.readFile(ART_BIBLE_PATH, 'utf8');
  const sectionMatch = md.match(/## 4\. 팔레트[\s\S]*?(?=\n## 5\.|\n---\n|$)/);
  if (!sectionMatch) {
    throw new Error('Could not locate Section 4 (## 4. 팔레트) in docs/ART-BIBLE.md');
  }
  const hexes = [...sectionMatch[0].matchAll(/`(#[0-9A-Fa-f]{6})`/g)].map((m) =>
    m[1].toUpperCase()
  );
  const uniqueHexes = [...new Set(hexes)];
  if (uniqueHexes.length !== 16) {
    throw new Error(
      `Expected 16 palette HEX codes in docs/ART-BIBLE.md Section 4, found ${uniqueHexes.length}`
    );
  }
  const changed =
    JSON.stringify(catalog.paletteHex) !== JSON.stringify(uniqueHexes);
  catalog.paletteHex = uniqueHexes;
  if (changed) {
    await fs.writeFile(
      CATALOG_PATH,
      `${JSON.stringify(catalog, null, 2)}\n`,
      'utf8'
    );
    console.log(
      `[process-sheets] --sync-palette: updated asset-catalog.json with ${uniqueHexes.length} HEX colors from docs/ART-BIBLE.md`
    );
  } else {
    console.log(
      `[process-sheets] --sync-palette: paletteHex already matches docs/ART-BIBLE.md (${uniqueHexes.length} colors)`
    );
  }
}

/**
 * Convert any file in tools/assets/raw/ with a .png extension that is actually JPEG/WebP into a true PNG.
 */
async function normalizeRawPngFiles() {
  const entries = await fs.readdir(RAW_DIR);
  const converted = [];

  for (const name of entries) {
    if (!name.toLowerCase().endsWith('.png')) continue;
    const fullPath = path.join(RAW_DIR, name);
    const meta = await sharp(fullPath).metadata();
    if (meta.format !== 'png') {
      const pngBuf = await sharp(fullPath)
        .png({ compressionLevel: 9 })
        .toBuffer();
      const tmpPath = `${fullPath}.tmp.png`;
      await fs.writeFile(tmpPath, pngBuf);
      await fs.rename(tmpPath, fullPath);
      converted.push(`${name} (${meta.format} -> png)`);
    }
  }

  if (converted.length > 0) {
    console.log(
      `[process-sheets] Normalized ${converted.length} misnamed raw PNG file(s): ${converted.join(', ')}`
    );
  }
  return converted;
}

async function resolveSheetPath(fileName) {
  const direct = path.join(RAW_DIR, fileName);
  try {
    await fs.access(direct);
    return direct;
  } catch {
    const ext = path.extname(fileName);
    const stem = fileName.slice(0, fileName.length - ext.length);
    for (const altExt of ['.png', '.jpg', '.jpeg', '.webp']) {
      const candidate = path.join(RAW_DIR, `${stem}${altExt}`);
      try {
        await fs.access(candidate);
        return candidate;
      } catch {
        // continue
      }
    }
    throw new Error(`Missing raw sheet: ${direct}`);
  }
}

/**
 * Deterministic toroidal hash for seamless paper-fiber and sand-grain noise.
 */
function periodicHash(ix, iy, period, seed) {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let n =
    Math.imul(x, 374761393) +
    Math.imul(y, 668265263) +
    Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295; // [0, 1]
}

function periodicValueNoise(x, y, size, freq, seed) {
  const fx = (x / size) * freq;
  const fy = (y / size) * freq;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);

  const n00 = periodicHash(x0, y0, freq, seed);
  const n10 = periodicHash(x0 + 1, y0, freq, seed);
  const n01 = periodicHash(x0, y0 + 1, freq, seed);
  const n11 = periodicHash(x0 + 1, y0 + 1, freq, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

/**
 * Procedurally generate 144x144 seamless asphalt road tile:
 * - Base #D8CDBB (warm craft-paper stone tone from ART-BIBLE.md)
 * - Subtle periodic paper fiber texture
 * - Exact zero brightness difference across opposite edges
 */
function generateProceduralAsphaltRoad(tileSize) {
  const [baseR, baseG, baseB] = hexToRgb('#D8CDBB');
  const buf = Buffer.alloc(tileSize * tileSize * 4);
  const lumOffsets = new Float64Array(tileSize * tileSize);

  for (let y = 0; y < tileSize; y++) {
    for (let x = 0; x < tileSize; x++) {
      const coarse = periodicValueNoise(x, y, tileSize, 6, 11) - 0.5;
      const mid = periodicValueNoise(x, y, tileSize, 18, 29) - 0.5;
      const fine = periodicValueNoise(x, y, tileSize, 48, 73) - 0.5;
      const fiberH = periodicValueNoise(x, y * 3, tileSize, 12, 101) - 0.5;
      const fiberV = periodicValueNoise(x * 3, y, tileSize, 12, 137) - 0.5;

      lumOffsets[y * tileSize + x] =
        coarse * 5.0 + mid * 4.0 + fine * 3.0 + (fiberH + fiberV) * 1.8;
    }
  }

  for (let y = 0; y < tileSize; y++) {
    const avg =
      (lumOffsets[y * tileSize + 0] + lumOffsets[y * tileSize + (tileSize - 1)]) *
      0.5;
    lumOffsets[y * tileSize + 0] = avg;
    lumOffsets[y * tileSize + (tileSize - 1)] = avg;
  }
  for (let x = 0; x < tileSize; x++) {
    const avg =
      (lumOffsets[0 * tileSize + x] + lumOffsets[(tileSize - 1) * tileSize + x]) *
      0.5;
    lumOffsets[0 * tileSize + x] = avg;
    lumOffsets[(tileSize - 1) * tileSize + x] = avg;
  }

  for (let i = 0; i < tileSize * tileSize; i++) {
    const d = lumOffsets[i];
    const idx = i * 4;
    buf[idx] = clampByte(baseR + d);
    buf[idx + 1] = clampByte(baseG + d * 0.96);
    buf[idx + 2] = clampByte(baseB + d * 0.9);
    buf[idx + 3] = 255;
  }

  return buf;
}

/**
 * Procedurally generate 144x144 seamless playground sand/dirt tile:
 * - Warm sand base (#EAD2B0 — muted midpoint between ART-BIBLE #F6EBD9 cream and #F4B998 peach)
 * - Subtle periodic sand-grain noise and tiny soft sand specks
 * - Exact zero brightness difference across opposite edges
 */
function generateProceduralDirtPlayground(tileSize) {
  const [baseR, baseG, baseB] = hexToRgb('#EAD2B0');
  const buf = Buffer.alloc(tileSize * tileSize * 4);
  const lumOffsets = new Float64Array(tileSize * tileSize);

  for (let y = 0; y < tileSize; y++) {
    for (let x = 0; x < tileSize; x++) {
      const gentleWave = periodicValueNoise(x, y, tileSize, 4, 211) - 0.5;
      const midSand = periodicValueNoise(x, y, tileSize, 16, 239) - 0.5;
      const fineGrain = periodicValueNoise(x, y, tileSize, 72, 277) - 0.5;
      // Subtle high-frequency sand speckle (strictly toroidal)
      const speckRaw = periodicHash(x, y, tileSize, 313);
      const speck = speckRaw > 0.975 ? -7.5 : speckRaw < 0.025 ? 5.5 : 0;

      lumOffsets[y * tileSize + x] =
        gentleWave * 4.5 + midSand * 4.5 + fineGrain * 5.0 + speck;
    }
  }

  // Enforce exact zero brightness delta on opposite borders
  for (let y = 0; y < tileSize; y++) {
    const avg =
      (lumOffsets[y * tileSize + 0] + lumOffsets[y * tileSize + (tileSize - 1)]) *
      0.5;
    lumOffsets[y * tileSize + 0] = avg;
    lumOffsets[y * tileSize + (tileSize - 1)] = avg;
  }
  for (let x = 0; x < tileSize; x++) {
    const avg =
      (lumOffsets[0 * tileSize + x] + lumOffsets[(tileSize - 1) * tileSize + x]) *
      0.5;
    lumOffsets[0 * tileSize + x] = avg;
    lumOffsets[(tileSize - 1) * tileSize + x] = avg;
  }

  for (let i = 0; i < tileSize * tileSize; i++) {
    const d = lumOffsets[i];
    const idx = i * 4;
    buf[idx] = clampByte(baseR + d);
    buf[idx + 1] = clampByte(baseG + d * 0.92);
    buf[idx + 2] = clampByte(baseB + d * 0.8);
    buf[idx + 3] = 255;
  }

  return buf;
}

/**
 * Clean tiny bottom-right generator watermark if present on full-bleed 1:1 tiles,
 * level linear edge illumination gradients, and apply subtle cosine border wrap.
 */
function polishSeamlessTile(data, size, mode = 'organic') {
  const patch = 7;
  for (let dy = 0; dy < patch; dy++) {
    for (let dx = 0; dx < patch; dx++) {
      const dstX = size - patch + dx;
      const dstY = size - patch + dy;
      const srcX = size - patch * 2 + dx;
      const srcY = size - patch * 2 + dy;
      const dstIdx = (dstY * size + dstX) * 4;
      const srcIdx = (srcY * size + srcX) * 4;
      data[dstIdx] = data[srcIdx];
      data[dstIdx + 1] = data[srcIdx + 1];
      data[dstIdx + 2] = data[srcIdx + 2];
    }
  }

  const strip = 4;
  const meanStrip = (x0, y0, w, h) => {
    let r = 0,
      g = 0,
      b = 0,
      c = 0;
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        const idx = (y * size + x) * 4;
        r += data[idx];
        g += data[idx + 1];
        b += data[idx + 2];
        c++;
      }
    }
    return [r / c, g / c, b / c];
  };

  const leftM = meanStrip(0, 0, strip, size);
  const rightM = meanStrip(size - strip, 0, strip, size);
  const topM = meanStrip(0, 0, size, strip);
  const botM = meanStrip(0, size - strip, size, strip);

  const dxR = rightM[0] - leftM[0];
  const dxG = rightM[1] - leftM[1];
  const dxB = rightM[2] - leftM[2];
  const dyR = botM[0] - topM[0];
  const dyG = botM[1] - topM[1];
  const dyB = botM[2] - topM[2];

  for (let y = 0; y < size; y++) {
    const ty = y / (size - 1) - 0.5;
    for (let x = 0; x < size; x++) {
      const tx = x / (size - 1) - 0.5;
      const idx = (y * size + x) * 4;
      data[idx] = clampByte(data[idx] - tx * dxR - ty * dyR);
      data[idx + 1] = clampByte(data[idx + 1] - tx * dxG - ty * dyG);
      data[idx + 2] = clampByte(data[idx + 2] - tx * dxB - ty * dyB);
    }
  }

  const band = mode === 'geometric' ? 3 : 6;
  const copy = Buffer.from(data);

  for (let y = 0; y < size; y++) {
    for (let k = 0; k < band; k++) {
      const w = 0.5 * (1 + Math.cos((Math.PI * (k + 0.5)) / band)) * 0.5;
      const lIdx = (y * size + k) * 4;
      const rIdx = (y * size + (size - 1 - k)) * 4;
      for (let c = 0; c < 3; c++) {
        const lv = copy[lIdx + c];
        const rv = copy[rIdx + c];
        data[lIdx + c] = clampByte(lv * (1 - w) + rv * w);
        data[rIdx + c] = clampByte(rv * (1 - w) + lv * w);
      }
    }
  }

  const copy2 = Buffer.from(data);
  for (let x = 0; x < size; x++) {
    for (let k = 0; k < band; k++) {
      const w = 0.5 * (1 + Math.cos((Math.PI * (k + 0.5)) / band)) * 0.5;
      const tIdx = (k * size + x) * 4;
      const bIdx = ((size - 1 - k) * size + x) * 4;
      for (let c = 0; c < 3; c++) {
        const tv = copy2[tIdx + c];
        const bv = copy2[bIdx + c];
        data[tIdx + c] = clampByte(tv * (1 - w) + bv * w);
        data[bIdx + c] = clampByte(bv * (1 - w) + tv * w);
      }
    }
  }
}

async function computeAdaptiveGridDividers(filePath, width, height, cols, rows) {
  const colDivs = [0];
  const rowDivs = [0];
  if (cols === 1 && rows === 1) {
    colDivs.push(width);
    rowDivs.push(height);
    return { colDivs, rowDivs };
  }

  const { data } = await sharp(filePath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  for (let c = 1; c < cols; c++) {
    const nominal = Math.round((c * width) / cols);
    const searchRadius = Math.max(8, Math.round((width / cols) * 0.08));
    const minX = Math.max(1, nominal - searchRadius);
    const maxX = Math.min(width - 2, nominal + searchRadius);

    let bestX = nominal;
    let bestScore = Infinity;

    for (let x = minX; x <= maxX; x++) {
      let fgCount = 0;
      for (let y = 0; y < height; y += 2) {
        const idx = (y * width + x) * 4;
        if (
          data[idx + 3] > 0 &&
          !isStrongMagenta(data[idx], data[idx + 1], data[idx + 2])
        ) {
          fgCount++;
        }
      }
      const score = fgCount * 1000 + Math.abs(x - nominal);
      if (score < bestScore) {
        bestScore = score;
        bestX = x;
      }
    }
    colDivs.push(bestX);
  }
  colDivs.push(width);

  for (let r = 1; r < rows; r++) {
    const nominal = Math.round((r * height) / rows);
    const searchRadius = Math.max(8, Math.round((height / rows) * 0.08));
    const minY = Math.max(1, nominal - searchRadius);
    const maxY = Math.min(height - 2, nominal + searchRadius);

    let bestY = nominal;
    let bestScore = Infinity;

    for (let y = minY; y <= maxY; y++) {
      let fgCount = 0;
      for (let x = 0; x < width; x += 2) {
        const idx = (y * width + x) * 4;
        if (
          data[idx + 3] > 0 &&
          !isStrongMagenta(data[idx], data[idx + 1], data[idx + 2])
        ) {
          fgCount++;
        }
      }
      const score = fgCount * 1000 + Math.abs(y - nominal);
      if (score < bestScore) {
        bestScore = score;
        bestY = y;
      }
    }
    rowDivs.push(bestY);
  }
  rowDivs.push(height);

  return { colDivs, rowDivs };
}

function keyMagentaAndClean(data, width, height) {
  const total = width * height;
  const bgMask = new Uint8Array(total);

  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const a = data[idx + 3];
    if (a === 0) {
      bgMask[i] = 1;
      continue;
    }
    if (isStrongMagenta(r, g, b)) {
      data[idx + 3] = 0;
      bgMask[i] = 1;
    }
  }

  for (let pass = 0; pass < 3; pass++) {
    const toZero = [];
    const toDespill = [];

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const idx = i * 4;
        if (data[idx + 3] === 0) continue;

        let touchesBg = false;
        for (let dy = -1; dy <= 1 && !touchesBg; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= height) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            if (bgMask[ny * width + nx] === 1) {
              touchesBg = true;
              break;
            }
          }
        }
        if (!touchesBg) continue;

        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const magentaExcess = Math.min(r, b) - g;
        const rbDiff = Math.abs(r - b);

        if (magentaExcess >= 34 && rbDiff <= 95 && b > g + 16) {
          toZero.push(i);
        } else if (magentaExcess >= 10 && b > g + 6) {
          toDespill.push(i);
        }
      }
    }

    for (const i of toZero) {
      data[i * 4 + 3] = 0;
      bgMask[i] = 1;
    }

    for (const i of toDespill) {
      const x = i % width;
      const y = (i - x) / width;
      const idx = i * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const magentaExcess = Math.min(r, b) - g;

      let nr = 0;
      let ng = 0;
      let nb = 0;
      let count = 0;

      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= width || (dx === 0 && dy === 0)) continue;
          const nIdx = (ny * width + nx) * 4;
          if (data[nIdx + 3] < 200) continue;
          const nExcess = Math.min(data[nIdx], data[nIdx + 2]) - data[nIdx + 1];
          if (nExcess < 12) {
            nr += data[nIdx];
            ng += data[nIdx + 1];
            nb += data[nIdx + 2];
            count++;
          }
        }
      }

      if (count > 0) {
        const avgR = Math.round(nr / count);
        const avgG = Math.round(ng / count);
        const avgB = Math.round(nb / count);
        const t = Math.min(1, magentaExcess / 32);
        data[idx] = Math.round(r * (1 - t) + avgR * t);
        data[idx + 1] = Math.round(g * (1 - t) + avgG * t);
        data[idx + 2] = Math.round(b * (1 - t) + avgB * t);
        if (magentaExcess >= 20) {
          data[idx + 3] = Math.round(data[idx + 3] * (1 - t * 0.5));
        }
      } else {
        const spill = Math.max(0, magentaExcess);
        data[idx] = Math.max(0, r - Math.round(spill * 0.9));
        data[idx + 2] = Math.max(0, b - Math.round(spill * 0.98));
      }
    }
  }

  const isolated = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (data[i * 4 + 3] === 0) continue;
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= width || (dx === 0 && dy === 0)) continue;
          if (data[(ny * width + nx) * 4 + 3] >= 24) {
            neighbors++;
          }
        }
      }
      if (neighbors <= 1) {
        isolated.push(i);
      }
    }
  }
  for (const i of isolated) {
    data[i * 4 + 3] = 0;
  }

  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    if (data[idx + 3] === 0) {
      data[idx] = 0;
      data[idx + 1] = 0;
      data[idx + 2] = 0;
    }
  }
}

function findTightBounds(data, width, height, alphaThreshold = 16) {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = data[(y * width + x) * 4 + 3];
      if (a >= alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return null;
  }
  return {
    left: minX,
    top: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}

function postResizeDespill(data, width, height) {
  const total = width * height;
  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const a = data[idx + 3];
    if (a === 0) {
      data[idx] = 0;
      data[idx + 1] = 0;
      data[idx + 2] = 0;
      continue;
    }
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const magentaExcess = Math.min(r, b) - g;
    const rbDiff = Math.abs(r - b);

    if (magentaExcess >= 24 && rbDiff <= 85) {
      if (a < 48) {
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 0;
      } else {
        data[idx] = Math.max(0, r - magentaExcess);
        data[idx + 2] = Math.max(0, b - magentaExcess);
      }
    }
  }
}

function analyzeSpriteQa(asset, rawBuffer, width, height, paletteRgb, exportTileSize) {
  const total = width * height;
  let opaqueCount = 0;
  let visibleCount = 0;
  let magentaResidualPixels = 0;
  let withinPaletteCount = 0;
  const distances = [];

  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const r = rawBuffer[idx];
    const g = rawBuffer[idx + 1];
    const b = rawBuffer[idx + 2];
    const a = rawBuffer[idx + 3];

    if (a >= 24) {
      visibleCount++;
      const magentaExcess = Math.min(r, b) - g;
      const rbDiff = Math.abs(r - b);
      if (magentaExcess >= 40 && rbDiff <= 75) {
        magentaResidualPixels++;
      }
    }

    if (a >= 128) {
      opaqueCount++;
      let minDist = Infinity;
      for (let p = 0; p < paletteRgb.length; p++) {
        const [pr, pg, pb] = paletteRgb[p];
        const d = colorDistance(r, g, b, pr, pg, pb);
        if (d < minDist) minDist = d;
      }
      distances.push(minDist);
      if (minDist <= 65) withinPaletteCount++;
    }
  }

  distances.sort((a, b) => a - b);
  const meanDist =
    distances.length > 0
      ? distances.reduce((acc, v) => acc + v, 0) / distances.length
      : 0;
  const p95Dist =
    distances.length > 0
      ? distances[Math.min(distances.length - 1, Math.floor(distances.length * 0.95))]
      : 0;

  const magentaRatio = visibleCount > 0 ? magentaResidualPixels / visibleCount : 0;
  const expectedWidth = Math.round(asset.tileWidth * exportTileSize);
  const expectedHeight = Math.round(asset.tileHeight * exportTileSize);
  const isHeightScaled =
    asset.category === 'character' || asset.scaleBy === 'height';

  let sizeOk = false;
  let expectedRule = '';
  if (asset.category === 'tile') {
    sizeOk = width === exportTileSize && height === exportTileSize;
    expectedRule = `${exportTileSize}x${exportTileSize}`;
  } else if (isHeightScaled) {
    sizeOk = height === expectedHeight && width >= 48 && width <= exportTileSize * 4;
    expectedRule = `height=${expectedHeight} (${asset.tileHeight}t), aspect-preserved`;
  } else {
    sizeOk = width === expectedWidth && height >= 36 && height <= exportTileSize * 6;
    expectedRule = `width=${expectedWidth}, aspect-preserved`;
  }

  let magentaStatus = 'PASS';
  if (magentaResidualPixels > 25 && magentaRatio > 0.001) {
    magentaStatus = 'FAIL';
  } else if (magentaResidualPixels > 0) {
    magentaStatus = 'WARN';
  }

  let paletteStatus = 'PASS';
  if (meanDist > 75) {
    paletteStatus = 'FAIL';
  } else if (meanDist > 50) {
    paletteStatus = 'WARN';
  }

  const sizeStatus = sizeOk ? 'PASS' : 'FAIL';

  let overallStatus = 'PASS';
  if (
    magentaStatus === 'FAIL' ||
    paletteStatus === 'FAIL' ||
    sizeStatus === 'FAIL'
  ) {
    overallStatus = 'FAIL';
  } else if (magentaStatus === 'WARN' || paletteStatus === 'WARN') {
    overallStatus = 'WARN';
  }

  return {
    key: asset.key,
    category: asset.category,
    width,
    height,
    expectedWidth,
    expectedHeight,
    opaquePixels: opaqueCount,
    status: overallStatus,
    checks: {
      magentaResidual: {
        status: magentaStatus,
        pixels: magentaResidualPixels,
        ratioPct: Number((magentaRatio * 100).toFixed(4)),
      },
      paletteDrift: {
        status: paletteStatus,
        meanDistance: Number(meanDist.toFixed(2)),
        p95Distance: Number(p95Dist.toFixed(2)),
        withinPalettePct: Number(
          (opaqueCount > 0 ? (withinPaletteCount / opaqueCount) * 100 : 0).toFixed(2)
        ),
      },
      sizeCheck: {
        status: sizeStatus,
        actual: `${width}x${height}`,
        expectedRule,
      },
    },
  };
}

/**
 * Evaluate edge-to-opposite-edge continuity AND 3x3 inner straight-line boundary detection.
 * Measures gradient across inner tile seams (x = W-1|W, 2W-1|2W and y = H-1|H, 2H-1|2H)
 * relative to interior adjacent-pixel baseline gradient so straight grid lines are detected.
 */
function analyzeTileSeam(rawBuffer, width, height) {
  const strip = 2;
  let lrSum = 0;
  let lrCount = 0;
  for (let y = 0; y < height; y++) {
    for (let s = 0; s < strip; s++) {
      const leftIdx = (y * width + s) * 4;
      const rightIdx = (y * width + (width - 1 - s)) * 4;
      lrSum += colorDistance(
        rawBuffer[leftIdx],
        rawBuffer[leftIdx + 1],
        rawBuffer[leftIdx + 2],
        rawBuffer[rightIdx],
        rawBuffer[rightIdx + 1],
        rawBuffer[rightIdx + 2]
      );
      lrCount++;
    }
  }

  let tbSum = 0;
  let tbCount = 0;
  for (let x = 0; x < width; x++) {
    for (let s = 0; s < strip; s++) {
      const topIdx = (s * width + x) * 4;
      const botIdx = ((height - 1 - s) * width + x) * 4;
      tbSum += colorDistance(
        rawBuffer[topIdx],
        rawBuffer[topIdx + 1],
        rawBuffer[topIdx + 2],
        rawBuffer[botIdx],
        rawBuffer[botIdx + 1],
        rawBuffer[botIdx + 2]
      );
      tbCount++;
    }
  }

  const horizontalEdgeDiff = lrSum / Math.max(1, lrCount);
  const verticalEdgeDiff = tbSum / Math.max(1, tbCount);
  const avgEdgeDiff = (horizontalEdgeDiff + verticalEdgeDiff) * 0.5;

  // Build 3x3 tiled grid and detect inner straight-line seam contrast vs interior gradient
  const w3 = width * 3;
  const h3 = height * 3;
  const pxAt = (x, y) => {
    const tx = x % width;
    const ty = y % height;
    return (ty * width + tx) * 4;
  };

  // Inner vertical seam lines at x = width - 1 -> width, x = 2*width - 1 -> 2*width
  let innerVSum = 0;
  let innerVCount = 0;
  for (const seamX of [width - 1, width * 2 - 1]) {
    for (let y = 0; y < h3; y++) {
      const a = pxAt(seamX, y);
      const b = pxAt(seamX + 1, y);
      innerVSum += colorDistance(
        rawBuffer[a],
        rawBuffer[a + 1],
        rawBuffer[a + 2],
        rawBuffer[b],
        rawBuffer[b + 1],
        rawBuffer[b + 2]
      );
      innerVCount++;
    }
  }

  // Inner horizontal seam lines at y = height - 1 -> height, y = 2*height - 1 -> 2*height
  let innerHSum = 0;
  let innerHCount = 0;
  for (const seamY of [height - 1, height * 2 - 1]) {
    for (let x = 0; x < w3; x++) {
      const a = pxAt(x, seamY);
      const b = pxAt(x, seamY + 1);
      innerHSum += colorDistance(
        rawBuffer[a],
        rawBuffer[a + 1],
        rawBuffer[a + 2],
        rawBuffer[b],
        rawBuffer[b + 1],
        rawBuffer[b + 2]
      );
      innerHCount++;
    }
  }

  // Interior baseline adjacent-pixel gradient (excluding outer/seam boundaries)
  let interiorSum = 0;
  let interiorCount = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const c = (y * width + x) * 4;
      const r = (y * width + (x + 1)) * 4;
      const d = ((y + 1) * width + x) * 4;
      interiorSum += colorDistance(
        rawBuffer[c],
        rawBuffer[c + 1],
        rawBuffer[c + 2],
        rawBuffer[r],
        rawBuffer[r + 1],
        rawBuffer[r + 2]
      );
      interiorSum += colorDistance(
        rawBuffer[c],
        rawBuffer[c + 1],
        rawBuffer[c + 2],
        rawBuffer[d],
        rawBuffer[d + 1],
        rawBuffer[d + 2]
      );
      interiorCount += 2;
    }
  }

  const innerVerticalLineGradient = innerVSum / Math.max(1, innerVCount);
  const innerHorizontalLineGradient = innerHSum / Math.max(1, innerHCount);
  const innerSeamGradient =
    (innerVerticalLineGradient + innerHorizontalLineGradient) * 0.5;
  const interiorBaselineGradient = interiorSum / Math.max(1, interiorCount);
  const innerLineRatio =
    innerSeamGradient / Math.max(1, interiorBaselineGradient);
  const innerLineDetected = innerLineRatio > 1.6 && innerSeamGradient > 10;

  const baseScore = 100 - avgEdgeDiff * 0.9;
  const innerLinePenalty =
    innerLineRatio > 1.35 && innerSeamGradient > 8
      ? (innerLineRatio - 1.35) * 25
      : 0;
  const seamScore = Math.max(
    0,
    Math.min(100, Math.round(baseScore - innerLinePenalty))
  );

  let status = 'PASS';
  if (seamScore < 50 || innerLineDetected) status = 'FAIL';
  else if (seamScore < 70) status = 'WARN';

  return {
    seamScore,
    status,
    horizontalEdgeDiff: Number(horizontalEdgeDiff.toFixed(2)),
    verticalEdgeDiff: Number(verticalEdgeDiff.toFixed(2)),
    avgEdgeDiff: Number(avgEdgeDiff.toFixed(2)),
    innerVerticalLineGradient: Number(innerVerticalLineGradient.toFixed(2)),
    innerHorizontalLineGradient: Number(innerHorizontalLineGradient.toFixed(2)),
    interiorBaselineGradient: Number(interiorBaselineGradient.toFixed(2)),
    innerLineRatio: Number(innerLineRatio.toFixed(2)),
    innerLineDetected,
  };
}

function shelfPack(sprites, maxWidth = 2048, padding = 4) {
  const sorted = [...sprites].sort(
    (a, b) => b.height - a.height || b.width - a.width
  );
  let cursorX = padding;
  let cursorY = padding;
  let rowHeight = 0;
  let atlasWidth = 0;
  const placements = [];

  for (const sprite of sorted) {
    if (cursorX + sprite.width + padding > maxWidth && cursorX > padding) {
      cursorX = padding;
      cursorY += rowHeight + padding;
      rowHeight = 0;
    }
    placements.push({
      sprite,
      x: cursorX,
      y: cursorY,
    });
    cursorX += sprite.width + padding;
    if (cursorX > atlasWidth) atlasWidth = cursorX;
    if (sprite.height > rowHeight) rowHeight = sprite.height;
  }

  const atlasHeight = cursorY + rowHeight + padding;
  const finalWidth = Math.ceil(atlasWidth / 4) * 4;
  const finalHeight = Math.ceil(atlasHeight / 4) * 4;

  return { width: finalWidth, height: finalHeight, placements };
}

async function buildPreviewSheet(sprites, outPath) {
  const cols = 7;
  const rows = Math.ceil(sprites.length / cols);
  const cellW = 240;
  const cellH = 260;
  const labelH = 44;
  const pad = 16;
  const headerH = 56;
  const canvasW = cols * cellW + (cols + 1) * pad;
  const canvasH = headerH + rows * cellH + (rows + 1) * pad;

  const composites = [];
  const svgRects = [];
  const svgTexts = [];

  svgTexts.push(
    `<text x="${pad}" y="36" font-family="sans-serif" font-size="22" font-weight="bold" fill="#FBF6EE">Dongne Asset Pipeline Preview (${sprites.length} assets, 3x = 144px/tile)</text>`
  );

  for (let i = 0; i < sprites.length; i++) {
    const s = sprites[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cx = pad + col * (cellW + pad);
    const cy = headerH + pad + row * (cellH + pad);

    svgRects.push(
      `<rect x="${cx}" y="${cy}" width="${cellW}" height="${cellH}" rx="10" fill="#F6EBD9" stroke="#D8CDBB" stroke-width="2" />`
    );
    svgRects.push(
      `<rect x="${cx}" y="${cy + cellH - labelH}" width="${cellW}" height="${labelH}" rx="0" fill="#3E4A5C" />`
    );
    svgTexts.push(
      `<text x="${cx + cellW / 2}" y="${cy + cellH - 24}" text-anchor="middle" font-family="monospace" font-size="13" font-weight="bold" fill="#FBF6EE">${escapeXml(s.asset.key)}</text>`
    );
    svgTexts.push(
      `<text x="${cx + cellW / 2}" y="${cy + cellH - 8}" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#D8CDBB">${s.width}x${s.height}px (${s.asset.tileWidth}x${s.asset.tileHeight}t) · ${s.qa.status}</text>`
    );

    const maxPreviewW = cellW - 24;
    const maxPreviewH = cellH - labelH - 20;
    const resizedPng = await sharp(s.pngBuffer)
      .resize({
        width: maxPreviewW,
        height: maxPreviewH,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .png()
      .toBuffer();

    const meta = await sharp(resizedPng).metadata();
    const ox = Math.round(cx + (cellW - meta.width) / 2);
    const oy = Math.round(cy + (cellH - labelH - meta.height) / 2);

    composites.push({ input: resizedPng, left: ox, top: oy });
  }

  const bgSvg = Buffer.from(
    `<svg width="${canvasW}" height="${canvasH}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#2B3340" />
      ${svgRects.join('\n')}
      ${svgTexts.join('\n')}
    </svg>`
  );

  await sharp(bgSvg).composite(composites).png().toFile(outPath);
}

async function buildTileSeamPreview(seamTiles, tileSize, outPath) {
  const cols = 3;
  const rows = Math.ceil(seamTiles.length / cols);
  const blockSize = tileSize * 3;
  const labelH = 52;
  const pad = 24;
  const headerH = 60;
  const canvasW = cols * blockSize + (cols + 1) * pad;
  const canvasH = headerH + rows * (blockSize + labelH) + (rows + 1) * pad;

  const composites = [];
  const svgLabels = [];

  svgLabels.push(
    `<text x="${pad}" y="38" font-family="sans-serif" font-size="22" font-weight="bold" fill="#FBF6EE">Ground Tile 3x3 Seamless Check + Inner Line Detection</text>`
  );

  for (let i = 0; i < seamTiles.length; i++) {
    const { sprite, seam } = seamTiles[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const bx = pad + col * (blockSize + pad);
    const by = headerH + pad + row * (blockSize + labelH + pad);

    for (let ty = 0; ty < 3; ty++) {
      for (let tx = 0; tx < 3; tx++) {
        composites.push({
          input: sprite.pngBuffer,
          left: bx + tx * tileSize,
          top: by + ty * tileSize,
        });
      }
    }

    const badgeColor =
      seam.status === 'PASS'
        ? '#6E9A6A'
        : seam.status === 'WARN'
          ? '#E3B85C'
          : '#E8846B';

    svgLabels.push(
      `<rect x="${bx}" y="${by + blockSize}" width="${blockSize}" height="${labelH}" fill="#3E4A5C" />`
    );
    svgLabels.push(
      `<text x="${bx + 12}" y="${by + blockSize + 22}" font-family="monospace" font-size="14" font-weight="bold" fill="#FBF6EE">${escapeXml(sprite.asset.key)}</text>`
    );
    svgLabels.push(
      `<text x="${bx + blockSize - 12}" y="${by + blockSize + 22}" text-anchor="end" font-family="monospace" font-size="13" font-weight="bold" fill="${badgeColor}">score ${seam.seamScore}/100 (${seam.status})</text>`
    );
    svgLabels.push(
      `<text x="${bx + 12}" y="${by + blockSize + 41}" font-family="monospace" font-size="11" fill="#D8CDBB">innerLineRatio=${seam.innerLineRatio} (${seam.innerLineDetected ? 'GRID LINE DETECTED' : 'no grid line'})</text>`
    );
  }

  const bgSvg = Buffer.from(
    `<svg width="${canvasW}" height="${canvasH}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#2B3340" />
      ${svgLabels.join('\n')}
    </svg>`
  );

  await sharp(bgSvg).composite(composites).png().toFile(outPath);
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const catalogRaw = await fs.readFile(CATALOG_PATH, 'utf8');
  const catalog = JSON.parse(catalogRaw);

  if (args.has('--sync-palette')) {
    await syncPaletteFromArtBible(catalog);
  }

  await normalizeRawPngFiles();

  const exportTileSize = catalog.exportTileSize; // 144
  const exportScale = catalog.exportScale; // 3
  const renderScale = catalog.renderScale ?? Number((1 / exportScale).toFixed(6));
  const paletteRgb = catalog.paletteHex.map(hexToRgb);

  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.mkdir(PUBLIC_DONGNE_DIR, { recursive: true });

  const sheetMap = new Map();
  for (const s of catalog.sheets) {
    const filePath = await resolveSheetPath(s.file);
    const meta = await sharp(filePath).metadata();
    const { colDivs, rowDivs } = s.fullBleed
      ? { colDivs: [0, meta.width], rowDivs: [0, meta.height] }
      : await computeAdaptiveGridDividers(
          filePath,
          meta.width,
          meta.height,
          s.cols,
          s.rows
        );
    sheetMap.set(s.file, {
      ...s,
      filePath,
      width: meta.width,
      height: meta.height,
      colDivs,
      rowDivs,
    });
  }

  const processedSprites = [];

  for (const asset of catalog.assets) {
    let rawData;
    let outWidth;
    let outHeight;

    if (asset.procedural === 'asphalt_road') {
      rawData = generateProceduralAsphaltRoad(exportTileSize);
      outWidth = exportTileSize;
      outHeight = exportTileSize;
    } else if (asset.procedural === 'dirt_playground') {
      rawData = generateProceduralDirtPlayground(exportTileSize);
      outWidth = exportTileSize;
      outHeight = exportTileSize;
    } else {
      const sheet = sheetMap.get(asset.sheet);
      if (!sheet) {
        throw new Error(`Sheet "${asset.sheet}" not defined for asset "${asset.key}"`);
      }

      if (sheet.fullBleed && asset.category === 'tile') {
        const resizedObj = await sharp(sheet.filePath)
          .resize(exportTileSize, exportTileSize, {
            fit: 'fill',
            kernel: sharp.kernel.lanczos3,
          })
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });

        for (let i = 0; i < resizedObj.info.width * resizedObj.info.height; i++) {
          resizedObj.data[i * 4 + 3] = 255;
        }
        polishSeamlessTile(
          resizedObj.data,
          exportTileSize,
          sheet.seamBlendMode ?? 'organic'
        );

        rawData = resizedObj.data;
        outWidth = resizedObj.info.width;
        outHeight = resizedObj.info.height;
      } else {
        const x0 = sheet.colDivs[asset.cell.col];
        const x1 = sheet.colDivs[asset.cell.col + 1];
        const y0 = sheet.rowDivs[asset.cell.row];
        const y1 = sheet.rowDivs[asset.cell.row + 1];
        const cellW = x1 - x0;
        const cellH = y1 - y0;

        const { data, info } = await sharp(sheet.filePath)
          .extract({ left: x0, top: y0, width: cellW, height: cellH })
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });

        keyMagentaAndClean(data, info.width, info.height);

        const bounds = findTightBounds(data, info.width, info.height, 16);
        if (!bounds) {
          throw new Error(
            `Asset "${asset.key}" produced empty bounds after magenta keying.`
          );
        }

        let cropLeft = bounds.left;
        let cropTop = bounds.top;
        let cropWidth = bounds.width;
        let cropHeight = bounds.height;

        if (asset.category === 'tile' && cropWidth > 60 && cropHeight > 60) {
          const inset = 6;
          cropLeft += inset;
          cropTop += inset;
          cropWidth -= inset * 2;
          cropHeight -= inset * 2;
        }

        const croppedSharp = sharp(data, {
          raw: { width: info.width, height: info.height, channels: 4 },
        }).extract({
          left: cropLeft,
          top: cropTop,
          width: cropWidth,
          height: cropHeight,
        });

        let resizedObj;
        const isHeightScaled =
          asset.category === 'character' || asset.scaleBy === 'height';

        if (asset.category === 'tile') {
          resizedObj = await croppedSharp
            .resize(exportTileSize, exportTileSize, {
              fit: 'fill',
              kernel: sharp.kernel.lanczos3,
            })
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });

          for (let i = 0; i < resizedObj.info.width * resizedObj.info.height; i++) {
            resizedObj.data[i * 4 + 3] = 255;
          }
        } else if (isHeightScaled) {
          const targetHeight = Math.round(asset.tileHeight * exportTileSize);
          resizedObj = await croppedSharp
            .resize({
              height: targetHeight,
              kernel: sharp.kernel.lanczos3,
            })
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });

          postResizeDespill(
            resizedObj.data,
            resizedObj.info.width,
            resizedObj.info.height
          );
        } else {
          const targetWidth = Math.round(asset.tileWidth * exportTileSize);
          resizedObj = await croppedSharp
            .resize({
              width: targetWidth,
              kernel: sharp.kernel.lanczos3,
            })
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });

          postResizeDespill(
            resizedObj.data,
            resizedObj.info.width,
            resizedObj.info.height
          );
        }

        rawData = resizedObj.data;
        outWidth = resizedObj.info.width;
        outHeight = resizedObj.info.height;
      }
    }

    const pngBuffer = await sharp(rawData, {
      raw: {
        width: outWidth,
        height: outHeight,
        channels: 4,
      },
    })
      .png({ compressionLevel: 9 })
      .toBuffer();

    const qa = analyzeSpriteQa(
      asset,
      rawData,
      outWidth,
      outHeight,
      paletteRgb,
      exportTileSize
    );

    processedSprites.push({
      asset,
      width: outWidth,
      height: outHeight,
      rawBuffer: rawData,
      pngBuffer,
      qa,
    });
  }

  // 1. Pack Phaser 3 JSON Hash Atlas
  const packed = shelfPack(processedSprites, 2048, 4);
  const atlasPngPath = path.join(PUBLIC_DONGNE_DIR, 'dongne-atlas.png');
  const atlasJsonPath = path.join(PUBLIC_DONGNE_DIR, 'dongne-atlas.json');

  await sharp({
    create: {
      width: packed.width,
      height: packed.height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(
      packed.placements.map((p) => ({
        input: p.sprite.pngBuffer,
        left: p.x,
        top: p.y,
      }))
    )
    .png({ compressionLevel: 9 })
    .toFile(atlasPngPath);

  const frames = {};
  for (const p of packed.placements) {
    const s = p.sprite;
    frames[s.asset.key] = {
      frame: { x: p.x, y: p.y, w: s.width, h: s.height },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: s.width, h: s.height },
      sourceSize: { w: s.width, h: s.height },
      pivot: { x: s.asset.anchor[0], y: s.asset.anchor[1] },
    };
  }

  const atlasJson = {
    frames,
    meta: {
      app: 'reallife-world-dongne-asset-pipeline',
      version: catalog.version,
      image: 'dongne-atlas.png',
      format: 'RGBA8888',
      size: { w: packed.width, h: packed.height },
      scale: '1',
    },
  };
  await fs.writeFile(
    atlasJsonPath,
    `${JSON.stringify(atlasJson, null, 2)}\n`,
    'utf8'
  );

  // 2. Write anchors.json
  const anchorsAssets = {};
  for (const s of processedSprites) {
    anchorsAssets[s.asset.key] = {
      originX: s.asset.anchor[0],
      originY: s.asset.anchor[1],
      exportScale,
      renderScale,
      footprintTiles: s.asset.footprintTiles,
      displayNameKo: s.asset.displayNameKo,
      category: s.asset.category,
      tileWidth: s.asset.tileWidth,
      tileHeight: s.asset.tileHeight,
      width: s.width,
      height: s.height,
      defaultActionKey: s.asset.defaultActionKey,
      actionSource: s.asset.actionSource,
    };
  }

  const anchorsJson = {
    version: catalog.version,
    gameTileSize: catalog.gameTileSize,
    exportScale,
    exportTileSize,
    renderScale,
    assets: anchorsAssets,
  };
  await fs.writeFile(
    path.join(PUBLIC_DONGNE_DIR, 'anchors.json'),
    `${JSON.stringify(anchorsJson, null, 2)}\n`,
    'utf8'
  );

  // 3. Evaluate 3x3 seam quality + inner straight-line detection & build tile-seam-preview.png
  const spriteByKey = new Map(processedSprites.map((s) => [s.asset.key, s]));
  const seamResults = [];
  const seamReportMap = {};

  for (const tileKey of catalog.seamlessTileKeys) {
    const sprite = spriteByKey.get(tileKey);
    if (!sprite) {
      throw new Error(
        `Seamless tile key "${tileKey}" not found in processed sprites.`
      );
    }
    const seam = analyzeTileSeam(sprite.rawBuffer, sprite.width, sprite.height);
    seamResults.push({ sprite, seam });
    seamReportMap[tileKey] = seam;
  }

  await buildTileSeamPreview(
    seamResults,
    exportTileSize,
    path.join(OUT_DIR, 'tile-seam-preview.png')
  );

  // 4. Build preview-sheet.png
  await buildPreviewSheet(
    processedSprites,
    path.join(OUT_DIR, 'preview-sheet.png')
  );

  // 5. Write qa-report.json
  const assetReports = processedSprites.map((s) => s.qa);
  const summary = {
    totalAssets: assetReports.length,
    pass: assetReports.filter((r) => r.status === 'PASS').length,
    warn: assetReports.filter((r) => r.status === 'WARN').length,
    fail: assetReports.filter((r) => r.status === 'FAIL').length,
    atlasDimensions: `${packed.width}x${packed.height}`,
    seamlessTilesCount: seamResults.length,
    seamlessPass: seamResults.filter((r) => r.seam.status === 'PASS').length,
    seamlessWarn: seamResults.filter((r) => r.seam.status === 'WARN').length,
    seamlessFail: seamResults.filter((r) => r.seam.status === 'FAIL').length,
  };

  const qaReport = {
    generatedAt: new Date().toISOString(),
    catalogVersion: catalog.version,
    artBibleRef: catalog.artBibleRef,
    paletteHex: catalog.paletteHex,
    summary,
    tileSeamScores: seamReportMap,
    assets: assetReports,
  };

  await fs.writeFile(
    path.join(OUT_DIR, 'qa-report.json'),
    `${JSON.stringify(qaReport, null, 2)}\n`,
    'utf8'
  );

  console.log(
    `[process-sheets] Processed ${summary.totalAssets} assets -> atlas ${summary.atlasDimensions}`
  );
  console.log(
    `[process-sheets] Sprite QA: PASS=${summary.pass}, WARN=${summary.warn}, FAIL=${summary.fail}`
  );
  console.log(
    `[process-sheets] Seam QA (6 ground tiles + 3x3 inner-line check): PASS=${summary.seamlessPass}, WARN=${summary.seamlessWarn}, FAIL=${summary.seamlessFail}`
  );
  for (const { sprite, seam } of seamResults) {
    console.log(
      `  - ${sprite.asset.key}: score=${seam.seamScore}/100 (${seam.status}) [H=${seam.horizontalEdgeDiff}, V=${seam.verticalEdgeDiff}, innerLineRatio=${seam.innerLineRatio}, lineDetected=${seam.innerLineDetected}]`
    );
  }
}

main().catch((err) => {
  console.error('[process-sheets] Error:', err);
  process.exit(1);
});
