import type Phaser from "phaser";
import {
  ISO_TILE_HEIGHT,
  ISO_TILE_WIDTH,
  WORLD_ATLAS_KEY,
} from "../config/isoConstants";

export interface AtlasFrameMeta {
  key: string;
  originX: number;
  originY: number;
  width: number;
  height: number;
}

export const ATLAS_FRAME_META: Record<string, AtlasFrameMeta> = {
  // Ground tiles (64x32 diamond)
  tile_road: { key: "tile_road", originX: 0.5, originY: 0.5, width: 64, height: 32 },
  tile_sidewalk: { key: "tile_sidewalk", originX: 0.5, originY: 0.5, width: 64, height: 32 },
  tile_plaza: { key: "tile_plaza", originX: 0.5, originY: 0.5, width: 64, height: 32 },
  tile_grass: { key: "tile_grass", originX: 0.5, originY: 0.5, width: 64, height: 32 },
  tile_crosswalk: { key: "tile_crosswalk", originX: 0.5, originY: 0.5, width: 64, height: 32 },
  tile_portal: { key: "tile_portal", originX: 0.5, originY: 0.5, width: 64, height: 32 },
  ui_tile_cursor: { key: "ui_tile_cursor", originX: 0.5, originY: 0.5, width: 64, height: 32 },
  fx_sparkle: { key: "fx_sparkle", originX: 0.5, originY: 0.5, width: 16, height: 16 },

  // 2x2 Buildings (144x148, bottom diamond corner sits at y=140 -> center sits at y=108)
  bldg_burger_shop: { key: "bldg_burger_shop", originX: 0.5, originY: 108 / 148, width: 144, height: 148 },
  bldg_cafe: { key: "bldg_cafe", originX: 0.5, originY: 108 / 148, width: 144, height: 148 },
  bldg_bakery: { key: "bldg_bakery", originX: 0.5, originY: 108 / 148, width: 144, height: 148 },
  bldg_studio: { key: "bldg_studio", originX: 0.5, originY: 108 / 148, width: 144, height: 148 },

  // 1x1 Props (72x96, ground contact center at y=80)
  prop_billboard_burger: { key: "prop_billboard_burger", originX: 0.5, originY: 80 / 96, width: 72, height: 96 },
  prop_billboard_coupon: { key: "prop_billboard_coupon", originX: 0.5, originY: 80 / 96, width: 72, height: 96 },
  prop_sign_alley: { key: "prop_sign_alley", originX: 0.5, originY: 80 / 96, width: 72, height: 96 },
  prop_stall: { key: "prop_stall", originX: 0.5, originY: 80 / 96, width: 72, height: 96 },
  prop_lamp: { key: "prop_lamp", originX: 0.5, originY: 80 / 96, width: 72, height: 96 },
  prop_tree: { key: "prop_tree", originX: 0.5, originY: 80 / 96, width: 72, height: 96 },
  prop_bench: { key: "prop_bench", originX: 0.5, originY: 80 / 96, width: 72, height: 96 },
  prop_portal_arch: { key: "prop_portal_arch", originX: 0.5, originY: 86 / 104, width: 96, height: 104 },

  // Player avatar frames (48x64, feet at y=54)
  player_idle: { key: "player_idle", originX: 0.5, originY: 54 / 64, width: 48, height: 64 },
  player_walk_1: { key: "player_walk_1", originX: 0.5, originY: 54 / 64, width: 48, height: 64 },
  player_walk_2: { key: "player_walk_2", originX: 0.5, originY: 54 / 64, width: 48, height: 64 },
};

function drawDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number
) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - h / 2);
  ctx.lineTo(cx + w / 2, cy);
  ctx.lineTo(cx, cy + h / 2);
  ctx.lineTo(cx - w / 2, cy);
  ctx.closePath();
}

function drawIsoBox(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  halfW: number,
  halfH: number,
  height: number,
  topColor: string,
  leftColor: string,
  rightColor: string,
  strokeColor = "rgba(62, 42, 32, 0.35)"
) {
  const topY = baseY - height;

  // Left face
  ctx.beginPath();
  ctx.moveTo(cx - halfW, baseY - halfH);
  ctx.lineTo(cx, baseY);
  ctx.lineTo(cx, topY);
  ctx.lineTo(cx - halfW, topY - halfH);
  ctx.closePath();
  ctx.fillStyle = leftColor;
  ctx.fill();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Right face
  ctx.beginPath();
  ctx.moveTo(cx + halfW, baseY - halfH);
  ctx.lineTo(cx, baseY);
  ctx.lineTo(cx, topY);
  ctx.lineTo(cx + halfW, topY - halfH);
  ctx.closePath();
  ctx.fillStyle = rightColor;
  ctx.fill();
  ctx.stroke();

  // Top face
  ctx.beginPath();
  ctx.moveTo(cx, topY - halfH * 2);
  ctx.lineTo(cx + halfW, topY - halfH);
  ctx.lineTo(cx, topY);
  ctx.lineTo(cx - halfW, topY - halfH);
  ctx.closePath();
  ctx.fillStyle = topColor;
  ctx.fill();
  ctx.stroke();
}

function drawTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  kind: string
) {
  const cx = x + ISO_TILE_WIDTH / 2;
  const cy = y + ISO_TILE_HEIGHT / 2;

  ctx.save();
  drawDiamond(ctx, cx, cy, ISO_TILE_WIDTH, ISO_TILE_HEIGHT);

  if (kind === "tile_road") {
    ctx.fillStyle = "#5b5c69";
    ctx.fill();
    ctx.strokeStyle = "#4d4e5b";
    ctx.lineWidth = 1;
    ctx.stroke();

    // Subtle warm asphalt speckles & center dashed stripe
    ctx.strokeStyle = "rgba(255, 241, 208, 0.65)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy - 4);
    ctx.lineTo(cx + 8, cy + 4);
    ctx.stroke();
  } else if (kind === "tile_crosswalk") {
    ctx.fillStyle = "#5b5c69";
    ctx.fill();
    ctx.strokeStyle = "#4d4e5b";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.strokeStyle = "#fff5e1";
    ctx.lineWidth = 2.5;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(cx - 12 + i * 7, cy + 2 + i * 3.5);
      ctx.lineTo(cx + 4 + i * 7, cy - 6 + i * 3.5);
      ctx.stroke();
    }
  } else if (kind === "tile_sidewalk") {
    ctx.fillStyle = "#ebd8be";
    ctx.fill();
    ctx.strokeStyle = "#d4bc9b";
    ctx.lineWidth = 1;
    ctx.stroke();

    // Soft brick seam accent
    ctx.strokeStyle = "rgba(181, 149, 114, 0.32)";
    ctx.beginPath();
    ctx.moveTo(cx - 14, cy);
    ctx.lineTo(cx, cy - 7);
    ctx.lineTo(cx + 14, cy);
    ctx.stroke();
  } else if (kind === "tile_plaza") {
    ctx.fillStyle = "#f4e6cf";
    ctx.fill();
    ctx.strokeStyle = "#dec9a8";
    ctx.lineWidth = 1;
    ctx.stroke();

    drawDiamond(ctx, cx, cy, 34, 17);
    ctx.fillStyle = "#edd9bc";
    ctx.fill();
  } else if (kind === "tile_grass") {
    ctx.fillStyle = "#a8d59b";
    ctx.fill();
    ctx.strokeStyle = "#91c283";
    ctx.lineWidth = 1;
    ctx.stroke();

    // Cute tiny grass tufts
    ctx.strokeStyle = "#76a868";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy + 1);
    ctx.lineTo(cx - 10, cy - 3);
    ctx.moveTo(cx + 6, cy - 1);
    ctx.lineTo(cx + 8, cy - 5);
    ctx.stroke();
  } else if (kind === "tile_portal") {
    ctx.fillStyle = "#f6e7c1";
    ctx.fill();
    ctx.strokeStyle = "#e3b34c";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    drawDiamond(ctx, cx, cy, 42, 21);
    ctx.fillStyle = "rgba(126, 224, 189, 0.55)";
    ctx.fill();
    ctx.strokeStyle = "#48b692";
    ctx.stroke();
  } else if (kind === "ui_tile_cursor") {
    ctx.fillStyle = "rgba(255, 215, 102, 0.24)";
    ctx.fill();
    ctx.strokeStyle = "#ffbe3b";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.restore();
}

function drawBuilding(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  kind: "bldg_burger_shop" | "bldg_cafe" | "bldg_bakery" | "bldg_studio"
) {
  const cx = x + 72;
  const baseY = y + 136;

  ctx.save();

  // Soft ground contact shadow
  drawDiamond(ctx, cx, baseY - 28, 124, 62);
  ctx.fillStyle = "rgba(45, 32, 24, 0.16)";
  ctx.fill();

  const palettes = {
    bldg_burger_shop: {
      top: "#f6c9a5",
      left: "#fff1dc",
      right: "#f2dec3",
      roofTop: "#e35d49",
      roofLeft: "#c94735",
      roofRight: "#b33a29",
      awningA: "#e35d49",
      awningB: "#fff7ea",
      badgeBg: "#ffcf48",
      badgeText: "BURGER",
    },
    bldg_cafe: {
      top: "#d6e5d5",
      left: "#eef4ea",
      right: "#d8e6d5",
      roofTop: "#5f8c74",
      roofLeft: "#4c7460",
      roofRight: "#3e6250",
      awningA: "#5f8c74",
      awningB: "#f9f2e4",
      badgeBg: "#c98b54",
      badgeText: "CAFE",
    },
    bldg_bakery: {
      top: "#f5d7a3",
      left: "#f8e4c4",
      right: "#ebd0a6",
      roofTop: "#d98445",
      roofLeft: "#c26f34",
      roofRight: "#a95c27",
      awningA: "#d98445",
      awningB: "#fff6e5",
      badgeBg: "#f5b841",
      badgeText: "BUN",
    },
    bldg_studio: {
      top: "#d2e6f5",
      left: "#eef6fc",
      right: "#d6e6f2",
      roofTop: "#5c7ea3",
      roofLeft: "#496787",
      roofRight: "#3d5773",
      awningA: "#5c7ea3",
      awningB: "#ffffff",
      badgeBg: "#74b9e6",
      badgeText: "STUDIO",
    },
  };

  const p = palettes[kind];

  // Foundation plinth
  drawIsoBox(ctx, cx, baseY, 54, 27, 8, "#d4c3b0", "#bfa994", "#a8927d");
  // Main building body
  drawIsoBox(ctx, cx, baseY - 8, 50, 25, 52, p.top, p.left, p.right);
  // Roof parapet
  drawIsoBox(ctx, cx, baseY - 60, 54, 27, 10, p.roofTop, p.roofLeft, p.roofRight);

  // Warm glowing shopfront window on right-front facade
  ctx.beginPath();
  ctx.moveTo(cx + 8, baseY - 18);
  ctx.lineTo(cx + 42, baseY - 35);
  ctx.lineTo(cx + 42, baseY - 52);
  ctx.lineTo(cx + 8, baseY - 35);
  ctx.closePath();
  ctx.fillStyle = "#ffe59e";
  ctx.fill();
  ctx.strokeStyle = "#7a5338";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Cozy wooden entrance door on left-front facade
  ctx.beginPath();
  ctx.moveTo(cx - 32, baseY - 26);
  ctx.lineTo(cx - 14, baseY - 17);
  ctx.lineTo(cx - 14, baseY - 40);
  ctx.lineTo(cx - 32, baseY - 49);
  ctx.closePath();
  ctx.fillStyle = "#9e6640";
  ctx.fill();
  ctx.strokeStyle = "#694127";
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Door glass pane
  ctx.beginPath();
  ctx.moveTo(cx - 28, baseY - 35);
  ctx.lineTo(cx - 18, baseY - 30);
  ctx.lineTo(cx - 18, baseY - 38);
  ctx.lineTo(cx - 28, baseY - 43);
  ctx.closePath();
  ctx.fillStyle = "#fff1be";
  ctx.fill();

  // Striped isometric awning over right-front shop window
  for (let i = 0; i < 4; i++) {
    const t0 = i / 4;
    const t1 = (i + 1) / 4;
    const x0 = cx + 6 + t0 * 38;
    const y0 = baseY - 40 - t0 * 19;
    const x1 = cx + 6 + t1 * 38;
    const y1 = baseY - 40 - t1 * 19;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x1 + 8, y1 + 9);
    ctx.lineTo(x0 + 8, y0 + 9);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? p.awningA : p.awningB;
    ctx.fill();
    ctx.strokeStyle = "rgba(62,42,32,0.25)";
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // Rooftop cute mascot / icon
  if (kind === "bldg_burger_shop") {
    // Giant cute layered burger mascot on roof!
    const bx = cx;
    const by = baseY - 94;
    // Bottom bun
    ctx.fillStyle = "#e89f48";
    ctx.beginPath();
    ctx.ellipse(bx, by + 8, 17, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    // Patty
    ctx.fillStyle = "#6e3b24";
    ctx.beginPath();
    ctx.ellipse(bx, by + 4, 18, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cheese + lettuce
    ctx.fillStyle = "#ffd646";
    ctx.fillRect(bx - 13, by, 26, 4);
    ctx.fillStyle = "#76c959";
    ctx.beginPath();
    ctx.ellipse(bx, by, 17, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Top bun dome
    ctx.fillStyle = "#f2a94e";
    ctx.beginPath();
    ctx.arc(bx, by - 1, 16, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#7a441f";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // Sesame seeds
    ctx.fillStyle = "#fff5d6";
    ctx.fillRect(bx - 6, by - 10, 2.5, 1.5);
    ctx.fillRect(bx + 2, by - 12, 2.5, 1.5);
    ctx.fillRect(bx + 7, by - 8, 2.5, 1.5);
  } else if (kind === "bldg_cafe") {
    // Cute steaming coffee cup on roof
    const bx = cx;
    const by = baseY - 94;
    ctx.fillStyle = "#fff8ee";
    ctx.strokeStyle = "#4d3629";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(bx - 11, by - 10, 22, 20, 4);
    ctx.fill();
    ctx.stroke();
    // Handle
    ctx.beginPath();
    ctx.arc(bx + 12, by, 5, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
    // Coffee sleeve
    ctx.fillStyle = "#c98b54";
    ctx.fillRect(bx - 10, by - 3, 20, 7);
    // Steam wisps
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(bx - 4, by - 14);
    ctx.quadraticCurveTo(bx - 7, by - 20, bx - 3, by - 24);
    ctx.moveTo(bx + 4, by - 14);
    ctx.quadraticCurveTo(bx + 7, by - 20, bx + 3, by - 24);
    ctx.stroke();
  } else if (kind === "bldg_bakery") {
    // Golden croissant emblem on roof
    const bx = cx;
    const by = baseY - 94;
    ctx.fillStyle = "#f2b24c";
    ctx.strokeStyle = "#8a521b";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.ellipse(bx, by, 16, 9, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx - 6, by - 7);
    ctx.lineTo(bx - 3, by + 7);
    ctx.moveTo(bx + 4, by - 7);
    ctx.lineTo(bx + 6, by + 7);
    ctx.stroke();
  } else {
    // Architect studio pitched drafting skylight
    drawIsoBox(ctx, cx, baseY - 72, 20, 10, 14, "#a8dcf8", "#8ecae6", "#6faec9");
  }

  // Cute front signboard badge
  ctx.fillStyle = p.badgeBg;
  ctx.strokeStyle = "#5c3b24";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(cx - 28, baseY - 81, 56, 15, 4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#3f2414";
  ctx.font = "bold 9px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(p.badgeText, cx, baseY - 73);

  ctx.restore();
}

function drawProp(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  kind: string
) {
  const cx = x + 36;
  const footY = y + 80;

  ctx.save();

  if (kind === "prop_billboard_burger" || kind === "prop_billboard_coupon") {
    // Ground shadow
    ctx.fillStyle = "rgba(45, 32, 24, 0.2)";
    ctx.beginPath();
    ctx.ellipse(cx, footY + 1, 20, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Twin steel legs
    ctx.fillStyle = "#6c757d";
    ctx.fillRect(cx - 14, footY - 26, 4, 26);
    ctx.fillRect(cx + 10, footY - 26, 4, 26);

    // Billboard board frame
    const isBurger = kind === "prop_billboard_burger";
    ctx.fillStyle = "#4a382c";
    ctx.beginPath();
    ctx.roundRect(cx - 28, footY - 68, 56, 42, 5);
    ctx.fill();

    ctx.fillStyle = isBurger ? "#fff4dc" : "#e6faf3";
    ctx.beginPath();
    ctx.roundRect(cx - 25, footY - 65, 50, 36, 3);
    ctx.fill();

    // Warm marquee bulbs along top
    ctx.fillStyle = "#ffd95a";
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(cx - 18 + i * 9, footY - 68, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    if (isBurger) {
      // Mini burger graphic + text
      ctx.fillStyle = "#e89f48";
      ctx.beginPath();
      ctx.arc(cx, footY - 52, 8, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = "#6e3b24";
      ctx.fillRect(cx - 8, footY - 52, 16, 3);
      ctx.fillStyle = "#e89f48";
      ctx.fillRect(cx - 8, footY - 49, 16, 3);
      ctx.fillStyle = "#c94735";
      ctx.font = "bold 7px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("BURGER 24H", cx, footY - 35);
    } else {
      // Coupon ticket badge + text
      ctx.fillStyle = "#ffbe3b";
      ctx.beginPath();
      ctx.roundRect(cx - 14, footY - 59, 28, 13, 3);
      ctx.fill();
      ctx.fillStyle = "#3f2414";
      ctx.font = "bold 7px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("COUPON", cx, footY - 50);
      ctx.fillStyle = "#2b7a62";
      ctx.font = "bold 7.5px sans-serif";
      ctx.fillText("COIN -> IRL", cx, footY - 35);
    }
  } else if (kind === "prop_sign_alley") {
    ctx.fillStyle = "rgba(45, 32, 24, 0.18)";
    ctx.beginPath();
    ctx.ellipse(cx, footY + 1, 10, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wooden post
    ctx.fillStyle = "#7f5539";
    ctx.fillRect(cx - 2.5, footY - 48, 5, 48);

    // Direction arrow signs
    ctx.fillStyle = "#f3d5a5";
    ctx.strokeStyle = "#5c3b24";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - 20, footY - 44);
    ctx.lineTo(cx + 16, footY - 44);
    ctx.lineTo(cx + 22, footY - 38);
    ctx.lineTo(cx + 16, footY - 32);
    ctx.lineTo(cx - 20, footY - 32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#4d2f1a";
    ctx.font = "bold 7.5px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("버거골목", cx, footY - 35.5);
  } else if (kind === "prop_stall") {
    ctx.fillStyle = "rgba(45, 32, 24, 0.18)";
    ctx.beginPath();
    ctx.ellipse(cx, footY + 2, 24, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // Kiosk counter
    drawIsoBox(ctx, cx, footY + 4, 20, 10, 18, "#f0c999", "#c98b54", "#ad7240");
    // Poles
    ctx.fillStyle = "#6e472b";
    ctx.fillRect(cx - 17, footY - 40, 2.5, 24);
    ctx.fillRect(cx + 15, footY - 40, 2.5, 24);
    // Striped canopy
    drawIsoBox(ctx, cx, footY - 32, 24, 12, 7, "#e35d49", "#fff4e0", "#e35d49");
  } else if (kind === "prop_lamp") {
    ctx.fillStyle = "rgba(45, 32, 24, 0.16)";
    ctx.beginPath();
    ctx.ellipse(cx, footY + 1, 9, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft pre-baked warm light halo (zero runtime shader cost!)
    const grad = ctx.createRadialGradient(cx, footY - 56, 3, cx, footY - 56, 22);
    grad.addColorStop(0, "rgba(255, 232, 150, 0.65)");
    grad.addColorStop(1, "rgba(255, 232, 150, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, footY - 56, 22, 0, Math.PI * 2);
    ctx.fill();

    // Lamp pole
    ctx.fillStyle = "#3f4654";
    ctx.fillRect(cx - 2, footY - 54, 4, 54);
    ctx.fillRect(cx - 5, footY - 5, 10, 5);
    // Lantern bulb
    ctx.fillStyle = "#fff1a8";
    ctx.strokeStyle = "#3f4654";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, footY - 56, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (kind === "prop_tree") {
    ctx.fillStyle = "rgba(45, 32, 24, 0.18)";
    ctx.beginPath();
    ctx.ellipse(cx, footY + 2, 18, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wooden planter box
    drawIsoBox(ctx, cx, footY + 5, 14, 7, 10, "#9c7248", "#b38152", "#8f643b");
    // Trunk
    ctx.fillStyle = "#7c5234";
    ctx.fillRect(cx - 4, footY - 26, 8, 22);
    // Fluffy layered canopy
    ctx.fillStyle = "#69a864";
    ctx.beginPath();
    ctx.arc(cx - 10, footY - 34, 14, 0, Math.PI * 2);
    ctx.arc(cx + 10, footY - 34, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#85c778";
    ctx.beginPath();
    ctx.arc(cx, footY - 42, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#a5de95";
    ctx.beginPath();
    ctx.arc(cx - 4, footY - 48, 9, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "prop_bench") {
    ctx.fillStyle = "rgba(45, 32, 24, 0.16)";
    ctx.beginPath();
    ctx.ellipse(cx, footY + 2, 18, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    drawIsoBox(ctx, cx, footY + 2, 16, 8, 7, "#c98b54", "#9e6640", "#825232");
    drawIsoBox(ctx, cx - 5, footY - 6, 14, 5, 8, "#d99d66", "#b37644", "#8f5b32");
  } else if (kind === "prop_portal_arch") {
    const acx = x + 48;
    const afy = y + 86;
    // Two wooden pillars
    ctx.fillStyle = "#8f5a38";
    ctx.fillRect(acx - 32, afy - 62, 8, 62);
    ctx.fillRect(acx + 24, afy - 62, 8, 62);
    // Arch crossbeam
    ctx.fillStyle = "#c95b42";
    ctx.beginPath();
    ctx.roundRect(acx - 40, afy - 72, 80, 14, 5);
    ctx.fill();
    // Hanging warm lanterns
    ctx.fillStyle = "#ffd966";
    ctx.beginPath();
    ctx.arc(acx - 20, afy - 54, 4.5, 0, Math.PI * 2);
    ctx.arc(acx + 20, afy - 54, 4.5, 0, Math.PI * 2);
    ctx.fill();
    // Sign text
    ctx.fillStyle = "#fff7e6";
    ctx.font = "bold 8.5px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("해든 마을 →", acx, afy - 62.5);
  }

  ctx.restore();
}

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  pose: "idle" | "walk1" | "walk2"
) {
  const cx = x + 24;
  const footY = y + 54;
  const bob = pose === "idle" ? 0 : -2;
  const leftFootOffset = pose === "walk1" ? -3 : pose === "walk2" ? 3 : 0;
  const rightFootOffset = -leftFootOffset;

  ctx.save();

  // Contact shadow
  ctx.fillStyle = "rgba(40, 28, 20, 0.25)";
  ctx.beginPath();
  ctx.ellipse(cx, footY + 1, 11, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cute shoes
  ctx.fillStyle = "#5c3b24";
  ctx.beginPath();
  ctx.ellipse(cx - 4 + leftFootOffset, footY - 1, 4, 2.8, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + 4 + rightFootOffset, footY - 1, 4, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cozy jacket body
  ctx.fillStyle = "#4f9d8f";
  ctx.strokeStyle = "#2d4c47";
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.roundRect(cx - 9, footY - 22 + bob, 18, 19, 6);
  ctx.fill();
  ctx.stroke();

  // Warm scarf
  ctx.fillStyle = "#f26b4f";
  ctx.beginPath();
  ctx.roundRect(cx - 8, footY - 24 + bob, 16, 5, 2.5);
  ctx.fill();

  // Chibi head
  ctx.fillStyle = "#ffe1c6";
  ctx.strokeStyle = "#6e4b3a";
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(cx, footY - 33 + bob, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Warm brown hair cap
  ctx.fillStyle = "#5c3c28";
  ctx.beginPath();
  ctx.arc(cx, footY - 36 + bob, 11.2, Math.PI * 0.95, Math.PI * 2.05);
  ctx.closePath();
  ctx.fill();

  // Eyes & rosy cheeks
  ctx.fillStyle = "#2e2018";
  ctx.beginPath();
  ctx.arc(cx - 3.5, footY - 32 + bob, 1.4, 0, Math.PI * 2);
  ctx.arc(cx + 3.5, footY - 32 + bob, 1.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(242, 121, 110, 0.55)";
  ctx.beginPath();
  ctx.arc(cx - 6.5, footY - 29.5 + bob, 2, 0, Math.PI * 2);
  ctx.arc(cx + 6.5, footY - 29.5 + bob, 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Generates a single 1024x512 procedural texture atlas containing every ground tile,
 * building, billboard, street prop, cursor, sparkle, and character frame.
 * Sharing a single texture allows Phaser WebGL to batch the entire isometric world
 * into minimal draw calls for stable 60fps on mobile browsers.
 */
export function ensureWorldAtlas(scene: Phaser.Scene): void {
  if (scene.textures.exists(WORLD_ATLAS_KEY)) {
    return;
  }

  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to initialize 2D canvas context for procedural atlas.");
  }

  const frames: Array<{ name: string; x: number; y: number; w: number; h: number }> = [];

  // Row 0: Ground tiles & cursor
  const tileKeys = [
    "tile_road",
    "tile_sidewalk",
    "tile_plaza",
    "tile_grass",
    "tile_crosswalk",
    "tile_portal",
    "ui_tile_cursor",
  ];
  tileKeys.forEach((key, idx) => {
    const fx = 4 + idx * 72;
    const fy = 4;
    drawTile(ctx, fx, fy, key);
    frames.push({ name: key, x: fx, y: fy, w: 64, h: 32 });
  });

  // Sparkle particle (16x16)
  {
    const fx = 512;
    const fy = 4;
    const grad = ctx.createRadialGradient(fx + 8, fy + 8, 1, fx + 8, fy + 8, 7);
    grad.addColorStop(0, "rgba(255, 245, 190, 1)");
    grad.addColorStop(1, "rgba(255, 210, 90, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(fx + 8, fy + 8, 7, 0, Math.PI * 2);
    ctx.fill();
    frames.push({ name: "fx_sparkle", x: fx, y: fy, w: 16, h: 16 });
  }

  // Row 1: 2x2 Buildings
  const bldgKeys = [
    "bldg_burger_shop",
    "bldg_cafe",
    "bldg_bakery",
    "bldg_studio",
  ] as const;
  bldgKeys.forEach((key, idx) => {
    const fx = 4 + idx * 152;
    const fy = 56;
    drawBuilding(ctx, fx, fy, key);
    frames.push({ name: key, x: fx, y: fy, w: 144, h: 148 });
  });

  // Row 2: 1x1 Props & Portal Arch
  const propKeys = [
    "prop_billboard_burger",
    "prop_billboard_coupon",
    "prop_sign_alley",
    "prop_stall",
    "prop_lamp",
    "prop_tree",
    "prop_bench",
  ];
  propKeys.forEach((key, idx) => {
    const fx = 4 + idx * 80;
    const fy = 220;
    drawProp(ctx, fx, fy, key);
    frames.push({ name: key, x: fx, y: fy, w: 72, h: 96 });
  });
  {
    const fx = 564;
    const fy = 220;
    drawProp(ctx, fx, fy, "prop_portal_arch");
    frames.push({ name: "prop_portal_arch", x: fx, y: fy, w: 96, h: 104 });
  }

  // Row 3: Player frames
  const poses: Array<{ name: string; pose: "idle" | "walk1" | "walk2" }> = [
    { name: "player_idle", pose: "idle" },
    { name: "player_walk_1", pose: "walk1" },
    { name: "player_walk_2", pose: "walk2" },
  ];
  poses.forEach(({ name, pose }, idx) => {
    const fx = 4 + idx * 56;
    const fy = 340;
    drawPlayer(ctx, fx, fy, pose);
    frames.push({ name, x: fx, y: fy, w: 48, h: 64 });
  });

  const texture = scene.textures.addCanvas(WORLD_ATLAS_KEY, canvas);
  if (!texture) {
    throw new Error("Failed to register procedural atlas texture with Phaser.");
  }

  for (const f of frames) {
    texture.add(f.name, 0, f.x, f.y, f.w, f.h);
  }
}
