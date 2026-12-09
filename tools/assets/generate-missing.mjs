#!/usr/bin/env node
/**
 * Generates any missing raw sprite sheets in tools/assets/raw/ via Gemini Image API.
 * - If GEMINI_API_KEY is not set, exits cleanly (code 0) so manual sheets can be processed.
 * - If GEMINI_API_KEY is set and sheets are missing, loads STYLE BLOCK from docs/ART-BIBLE.md
 *   and up to 3 reference images from docs/art-references/ (or docs/references/).
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');

const CATALOG_PATH = path.join(__dirname, 'asset-catalog.json');
const RAW_DIR = path.join(__dirname, 'raw');
const ART_BIBLE_PATH = path.join(REPO_ROOT, 'docs/ART-BIBLE.md');
const REF_DIRS = [
  path.join(REPO_ROOT, 'docs/art-references'),
  path.join(REPO_ROOT, 'docs/references'),
];

const DEFAULT_STYLE_BLOCK =
  'STYLE: Paper cut-out pop-up book diorama. Every building, tree, prop and character looks like layered cut craft paper with clean visible paper edges, a very subtle paper fiber texture, and thin soft drop shadows between paper layers (shadow falls down-right). Flat fills with at most 2 tones per surface, no hard black outlines. Warm muted pastel palette only. Single soft light from the TOP-LEFT. Camera: top-down 3/4 orthographic view, looking down about 60 degrees, no perspective distortion, NOT isometric diamond. Korean neighborhood (dongne) setting. No text, no letters, no UI, no watermark.';

async function fileExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function readStyleBlock() {
  try {
    const md = await fs.readFile(ART_BIBLE_PATH, 'utf8');
    const match = md.match(/## 1\. STYLE BLOCK[\s\S]*?```[\r\n]+([\s\S]*?)```/);
    if (match && match[1].trim()) {
      return match[1].trim();
    }
  } catch {
    // Fall back to default style block
  }
  return DEFAULT_STYLE_BLOCK;
}

async function loadReferenceImages(maxCount = 3) {
  for (const dir of REF_DIRS) {
    if (!(await fileExists(dir))) continue;
    const entries = (await fs.readdir(dir))
      .filter((name) => /\.(png|jpe?g|webp)$/i.test(name))
      .sort()
      .slice(0, maxCount);

    const images = [];
    for (const name of entries) {
      const fullPath = path.join(dir, name);
      const buf = await fs.readFile(fullPath);
      const ext = path.extname(name).toLowerCase();
      const mimeType =
        ext === '.png'
          ? 'image/png'
          : ext === '.webp'
            ? 'image/webp'
            : 'image/jpeg';
      images.push({
        name,
        mimeType,
        base64: buf.toString('base64'),
      });
    }
    if (images.length > 0) return images;
  }
  return [];
}

async function generateSheetImage({ apiKey, model, styleBlock, references, sheet }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const promptText = [
    references.length > 0
      ? 'Use the attached images as the exact style reference.'
      : '',
    styleBlock,
    sheet.prompt,
    `Arrange cleanly in a ${sheet.cols}x${sheet.rows} grid with generous spacing between items, no overlap, no cropping, solid #FF00FF magenta background, no floor shadow.`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const parts = [
    ...references.map((ref) => ({
      inlineData: { mimeType: ref.mimeType, data: ref.base64 },
    })),
    { text: promptText },
  ];

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseModalities: ['IMAGE'],
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini API failed (${response.status}): ${errText.slice(0, 400)}`);
  }

  const json = await response.json();
  const candidates = json.candidates ?? [];
  for (const candidate of candidates) {
    const respParts = candidate.content?.parts ?? [];
    for (const part of respParts) {
      const inline = part.inlineData ?? part.inline_data;
      if (inline?.data) {
        return Buffer.from(inline.data, 'base64');
      }
    }
  }

  throw new Error(`Gemini API returned no image data for ${sheet.file}`);
}

async function main() {
  const catalog = JSON.parse(await fs.readFile(CATALOG_PATH, 'utf8'));
  await fs.mkdir(RAW_DIR, { recursive: true });

  const missingSheets = [];
  for (const sheet of catalog.sheets) {
    const targetPath = path.join(RAW_DIR, sheet.file);
    if (!(await fileExists(targetPath))) {
      missingSheets.push(sheet);
    }
  }

  if (missingSheets.length === 0) {
    console.log(
      `[generate-missing] All ${catalog.sheets.length} raw sheets are already present in tools/assets/raw/. Skipping generation.`
    );
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.log(
      `[generate-missing] GEMINI_API_KEY not set — skipping automatic generation for ${missingSheets.length} missing sheet(s): ${missingSheets.map((s) => s.file).join(', ')}`
    );
    return;
  }

  const model = process.env.GEMINI_IMAGE_MODEL?.trim() || 'gemini-2.5-flash-image';
  const styleBlock = await readStyleBlock();
  const references = await loadReferenceImages(3);

  console.log(
    `[generate-missing] Generating ${missingSheets.length} missing sheet(s) using ${model} with ${references.length} reference image(s)...`
  );

  for (const sheet of missingSheets) {
    const outPath = path.join(RAW_DIR, sheet.file);
    console.log(`  -> Generating ${sheet.file} (${sheet.cols}x${sheet.rows})...`);
    const imgBuf = await generateSheetImage({
      apiKey,
      model,
      styleBlock,
      references,
      sheet,
    });
    await fs.writeFile(outPath, imgBuf);
    console.log(`  ✓ Saved ${outPath}`);
  }
}

main().catch((err) => {
  console.error('[generate-missing] Error:', err);
  process.exit(1);
});
