import type * as Phaser from "phaser";
import type { FacingDir2D } from "../entities/Actor2D";

export type CharacterId =
  | "sora"
  | "haneul"
  | "yeonwoo"
  | "jisu"
  | "minseo"
  | "yuna"
  | "doyun"
  | "minjae"
  | "taeho"
  | "haedeun";

export type HairStyleKind =
  | "long_wave"
  | "bob"
  | "ponytail"
  | "twin_buns"
  | "long_straight"
  | "short"
  | "curly";

export type AccessoryKind =
  | "ribbon"
  | "beret"
  | "glasses"
  | "flower"
  | "sunhat"
  | "star_pin"
  | "apron"
  | "scarf"
  | "bucket_hat"
  | "none";

export interface CharacterSpec {
  id: CharacterId;
  name: string;
  tag: string;
  emoji: string;
  skin: string;
  hairColor: string;
  hairStyle: HairStyleKind;
  outfitMain: string;
  outfitAccent: string;
  bottomColor: string;
  isDress: boolean;
  accessory: AccessoryKind;
  accessoryColor: string;
}

export const CHARACTER_ROSTER: CharacterSpec[] = [
  {
    id: "sora",
    name: "소라",
    tag: "긴 웨이브 · 베이커리",
    emoji: "🥐",
    skin: "#fde3cf",
    hairColor: "#6d3f26",
    hairStyle: "long_wave",
    outfitMain: "#f48fb1",
    outfitAccent: "#fff8f0",
    bottomColor: "#e57399",
    isDress: true,
    accessory: "ribbon",
    accessoryColor: "#e11d48",
  },
  {
    id: "haneul",
    name: "하늘",
    tag: "단발 베레모 · 산책러",
    emoji: "🌊",
    skin: "#fee6d4",
    hairColor: "#262b38",
    hairStyle: "bob",
    outfitMain: "#60a5fa",
    outfitAccent: "#eff6ff",
    bottomColor: "#3b82f6",
    isDress: true,
    accessory: "beret",
    accessoryColor: "#38bdf8",
  },
  {
    id: "yeonwoo",
    name: "연우",
    tag: "포니테일 · 솔숲 도감",
    emoji: "🌲",
    skin: "#fce2cd",
    hairColor: "#2d4c3b",
    hairStyle: "ponytail",
    outfitMain: "#529b79",
    outfitAccent: "#e9f9ee",
    bottomColor: "#38785a",
    isDress: true,
    accessory: "glasses",
    accessoryColor: "#4a3220",
  },
  {
    id: "jisu",
    name: "지수",
    tag: "양갈래 만두 · 꽃핀",
    emoji: "🌸",
    skin: "#ffe8d6",
    hairColor: "#4a2c2a",
    hairStyle: "twin_buns",
    outfitMain: "#fbbf24",
    outfitAccent: "#fffbeb",
    bottomColor: "#f59e0b",
    isDress: true,
    accessory: "flower",
    accessoryColor: "#f472b6",
  },
  {
    id: "minseo",
    name: "민서",
    tag: "금발 보브 · 밀짚모자",
    emoji: "🌻",
    skin: "#fee7d5",
    hairColor: "#d99b43",
    hairStyle: "bob",
    outfitMain: "#34d399",
    outfitAccent: "#ecfdf5",
    bottomColor: "#10b981",
    isDress: true,
    accessory: "sunhat",
    accessoryColor: "#f3c969",
  },
  {
    id: "yuna",
    name: "유나",
    tag: "긴 생머리 · 별빛 코트",
    emoji: "🌙",
    skin: "#fde5d6",
    hairColor: "#2b2d5c",
    hairStyle: "long_straight",
    outfitMain: "#a78bfa",
    outfitAccent: "#f5f3ff",
    bottomColor: "#7c3aed",
    isDress: true,
    accessory: "star_pin",
    accessoryColor: "#fde047",
  },
  {
    id: "doyun",
    name: "도윤",
    tag: "목공 앞치마 · 장인",
    emoji: "🪵",
    skin: "#f7d5b8",
    hairColor: "#4f311c",
    hairStyle: "short",
    outfitMain: "#d97736",
    outfitAccent: "#fef3c7",
    bottomColor: "#5c4028",
    isDress: false,
    accessory: "apron",
    accessoryColor: "#854d0e",
  },
  {
    id: "minjae",
    name: "민재",
    tag: "웨이브 · 셰프 스카프",
    emoji: "🍔",
    skin: "#f8d8bc",
    hairColor: "#231f20",
    hairStyle: "curly",
    outfitMain: "#ef4444",
    outfitAccent: "#ffffff",
    bottomColor: "#374151",
    isDress: false,
    accessory: "scarf",
    accessoryColor: "#fbbf24",
  },
  {
    id: "taeho",
    name: "태호",
    tag: "버킷햇 · 강변 낚시꾼",
    emoji: "🎣",
    skin: "#f5d0b1",
    hairColor: "#3b2f2f",
    hairStyle: "short",
    outfitMain: "#0ea5e9",
    outfitAccent: "#e0f2fe",
    bottomColor: "#1e3a5f",
    isDress: false,
    accessory: "bucket_hat",
    accessoryColor: "#65a30d",
  },
  {
    id: "haedeun",
    name: "촌장 해든",
    tag: "은발 안경 · 마을 촌장",
    emoji: "🏡",
    skin: "#f9dcc4",
    hairColor: "#cbd5e1",
    hairStyle: "short",
    outfitMain: "#92400e",
    outfitAccent: "#fef3c7",
    bottomColor: "#451a03",
    isDress: false,
    accessory: "glasses",
    accessoryColor: "#334155",
  },
];

const STORAGE_KEY = "vica_play_05_avatar_v1";

export function loadSelectedCharacterId(): CharacterId {
  if (typeof window === "undefined") return "sora";
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw && CHARACTER_ROSTER.some((c) => c.id === raw)) {
      return raw as CharacterId;
    }
  } catch {
    // ignore storage errors
  }
  return "sora";
}

export function saveSelectedCharacterId(id: CharacterId): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // ignore storage errors
  }
}

export function getCharacterSpriteUrl(id: CharacterId): string {
  return `/assets/characters/${id}.png`;
}

export function getCharacterTextureKey(
  id: CharacterId,
  _facing?: FacingDir2D
): string {
  return `char_roster_${id}`;
}

export function preloadCharacterRosterTextures(scene: Phaser.Scene): void {
  for (const spec of CHARACTER_ROSTER) {
    const key = getCharacterTextureKey(spec.id);
    if (!scene.textures.exists(key)) {
      scene.load.image(key, getCharacterSpriteUrl(spec.id));
    }
  }
}

function drawCharacterCanvas(
  ctx: CanvasRenderingContext2D,
  spec: CharacterSpec,
  facing: FacingDir2D
): void {
  const cx = 32;
  ctx.clearRect(0, 0, 64, 96);

  // 1. Back hair layer for long hairstyles (so it flows behind shoulders!)
  ctx.fillStyle = spec.hairColor;
  if (spec.hairStyle === "long_wave" || spec.hairStyle === "long_straight") {
    ctx.beginPath();
    ctx.roundRect(cx - 17, 26, 34, 34, 12);
    ctx.fill();
  } else if (spec.hairStyle === "ponytail") {
    const px = facing === "char_left" ? cx + 13 : facing === "char_right" ? cx - 13 : cx + 11;
    ctx.beginPath();
    ctx.ellipse(px, 38, 6, 12, 0.25, 0, Math.PI * 2);
    ctx.fill();
  } else if (spec.hairStyle === "twin_buns") {
    ctx.beginPath();
    ctx.arc(cx - 14, 22, 7.5, 0, Math.PI * 2);
    ctx.arc(cx + 14, 22, 7.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Shoes & Legs
  ctx.fillStyle = "#3f2818";
  ctx.beginPath();
  ctx.roundRect(cx - 10, 78, 8, 8, 3);
  ctx.roundRect(cx + 2, 78, 8, 8, 3);
  ctx.fill();

  // 3. Body / Outfit (Dress vs Shirt+Pants)
  if (spec.isDress) {
    ctx.fillStyle = spec.outfitMain;
    ctx.beginPath();
    ctx.moveTo(cx - 12, 50);
    ctx.lineTo(cx + 12, 50);
    ctx.lineTo(cx + 16, 79);
    ctx.lineTo(cx - 16, 79);
    ctx.closePath();
    ctx.fill();

    // Cute white collar / lace trim
    ctx.fillStyle = spec.outfitAccent;
    ctx.beginPath();
    ctx.roundRect(cx - 8, 50, 16, 6, 3);
    ctx.fill();
    ctx.fillRect(cx - 14, 74, 28, 3);
  } else {
    // Pants
    ctx.fillStyle = spec.bottomColor;
    ctx.fillRect(cx - 10, 68, 8, 12);
    ctx.fillRect(cx + 2, 68, 8, 12);
    // Shirt / Jacket
    ctx.fillStyle = spec.outfitMain;
    ctx.beginPath();
    ctx.roundRect(cx - 13, 50, 26, 20, 6);
    ctx.fill();
    // Accent center
    ctx.fillStyle = spec.outfitAccent;
    ctx.fillRect(cx - 3, 52, 6, 16);
  }

  // Apron / Scarf outfit accessories
  if (spec.accessory === "apron") {
    ctx.fillStyle = spec.accessoryColor;
    ctx.beginPath();
    ctx.roundRect(cx - 9, 55, 18, 19, 4);
    ctx.fill();
  } else if (spec.accessory === "scarf") {
    ctx.fillStyle = spec.accessoryColor;
    ctx.beginPath();
    ctx.roundRect(cx - 11, 48, 22, 6, 3);
    ctx.fill();
  }

  // Arms
  ctx.fillStyle = spec.skin;
  ctx.beginPath();
  ctx.arc(cx - 14, 62, 4, 0, Math.PI * 2);
  ctx.arc(cx + 14, 62, 4, 0, Math.PI * 2);
  ctx.fill();

  // 4. Head
  ctx.fillStyle = spec.skin;
  ctx.beginPath();
  ctx.arc(cx, 34, 15, 0, Math.PI * 2);
  ctx.fill();

  // 5. Hair top / bangs
  ctx.fillStyle = spec.hairColor;
  ctx.beginPath();
  ctx.arc(cx, 31, 15.5, Math.PI, Math.PI * 2);
  ctx.fill();

  if (spec.hairStyle === "bob") {
    ctx.fillRect(cx - 16, 29, 5, 16);
    ctx.fillRect(cx + 11, 29, 5, 16);
  } else if (spec.hairStyle === "curly") {
    ctx.beginPath();
    ctx.arc(cx - 9, 22, 6, 0, Math.PI * 2);
    ctx.arc(cx, 20, 6.5, 0, Math.PI * 2);
    ctx.arc(cx + 9, 22, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Front face details (hidden when facing up)
  if (facing !== "char_up") {
    const eyeShift = facing === "char_left" ? -3 : facing === "char_right" ? 3 : 0;
    // Eyes
    ctx.fillStyle = "#2b1d14";
    ctx.beginPath();
    ctx.arc(cx - 5 + eyeShift, 35, 2.1, 0, Math.PI * 2);
    ctx.arc(cx + 5 + eyeShift, 35, 2.1, 0, Math.PI * 2);
    ctx.fill();
    // Rosy cheeks
    ctx.fillStyle = "rgba(244, 114, 182, 0.38)";
    ctx.beginPath();
    ctx.ellipse(cx - 9 + eyeShift, 39, 3, 1.8, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 9 + eyeShift, 39, 3, 1.8, 0, 0, Math.PI * 2);
    ctx.fill();
    // Smile
    ctx.strokeStyle = "#7c4a32";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx + eyeShift, 38.5, 3, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    // Glasses
    if (spec.accessory === "glasses") {
      ctx.strokeStyle = spec.accessoryColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx - 5 + eyeShift, 35, 4.2, 0, Math.PI * 2);
      ctx.arc(cx + 5 + eyeShift, 35, 4.2, 0, Math.PI * 2);
      ctx.moveTo(cx - 1 + eyeShift, 35);
      ctx.lineTo(cx + 1 + eyeShift, 35);
      ctx.stroke();
    }
  } else {
    // Full back of head hair when facing up
    ctx.fillStyle = spec.hairColor;
    ctx.beginPath();
    ctx.arc(cx, 33, 15.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 6. Headwear / Hair Accessories
  if (spec.accessory === "ribbon") {
    ctx.fillStyle = spec.accessoryColor;
    ctx.beginPath();
    ctx.ellipse(cx - 5, 19, 5, 3, -0.3, 0, Math.PI * 2);
    ctx.ellipse(cx + 5, 19, 5, 3, 0.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (spec.accessory === "beret") {
    ctx.fillStyle = spec.accessoryColor;
    ctx.beginPath();
    ctx.ellipse(cx + 2, 18, 15, 6.5, -0.15, 0, Math.PI * 2);
    ctx.fill();
  } else if (spec.accessory === "sunhat") {
    ctx.fillStyle = spec.accessoryColor;
    ctx.beginPath();
    ctx.ellipse(cx, 21, 20, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, 19, 10, Math.PI, Math.PI * 2);
    ctx.fill();
  } else if (spec.accessory === "bucket_hat") {
    ctx.fillStyle = spec.accessoryColor;
    ctx.beginPath();
    ctx.roundRect(cx - 13, 14, 26, 9, 4);
    ctx.fill();
    ctx.fillRect(cx - 17, 21, 34, 3);
  } else if (spec.accessory === "flower") {
    ctx.fillStyle = spec.accessoryColor;
    ctx.beginPath();
    ctx.arc(cx + 11, 22, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fde047";
    ctx.beginPath();
    ctx.arc(cx + 11, 22, 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (spec.accessory === "star_pin") {
    ctx.fillStyle = spec.accessoryColor;
    ctx.beginPath();
    ctx.arc(cx - 10, 23, 3.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Ensures all 10 character textures are ready. When preloaded via BootScene,
 * uses the illustrated 128x164 PNG sprites with linear filtering; otherwise
 * falls back to canvas rendering so tests/offline scenes never break.
 */
export function ensureCharacterRosterTextures(scene: Phaser.Scene): void {
  for (const spec of CHARACTER_ROSTER) {
    const key = getCharacterTextureKey(spec.id);
    if (scene.textures.exists(key)) continue;
    const canvasTex = scene.textures.createCanvas(key, 64, 96);
    if (!canvasTex) continue;
    const ctx = canvasTex.getContext();
    drawCharacterCanvas(ctx, spec, "char_down");
    canvasTex.refresh();
  }
}
