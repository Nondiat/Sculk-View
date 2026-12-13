import React, { useEffect, useRef } from 'react';
import type {
  CompassDisplayItem,
  CompassQualityMode,
  CompassSettings,
  ComputedMarker,
} from '../types/compass';
import {
  CLUSTER_THRESHOLD_DEG,
  clusterCompassMarkers,
  computeEffectiveTiltDeg,
  getCardinalPoints,
  getDirectionLabel,
  normalizeAngle360,
  shortestSignedAngle,
} from '../utils/compassMath';

interface SculkCompass3DProps {
  cameraYaw: number;
  cameraPitch: number;
  markers: ComputedMarker[];
  settings: CompassSettings;
  maxScale?: number;
  focusProgress?: number;
}

interface SlotPos {
  x: number;
  y: number;
  size: number;
}

interface MergeAnimEntry {
  botId: string;
  entrySign: -1 | 1;
  startTime: number;
  durationMs: number;
  playerColor: string;
  hairColor: string;
}

interface FormationShiftAnim {
  prevCount: number;
  startTime: number;
  durationMs: number;
}

interface AnimationTrackerState {
  initialized: boolean;
  prevMemberState: Map<string, { bearing: number; inGroup: boolean; groupSize: number }>;
  mergeAnims: Map<string, MergeAnimEntry>;
  formationShifts: Map<string, FormationShiftAnim>;
}

/**
 * Exact 1:1 port of SculkCompassHudRenderer.java (renderCompassCore) to HTML5 Canvas,
 * featuring Pixel / Standard / Ultra quality tiers, 5-degree player clustering ("Группа"),
 * and directional merge animations aligned to the exact approach side on the compass ring.
 */
const LOGICAL_WIDTH = 304;
const LOGICAL_HEIGHT = 224;
const INNER_R = 45.0;
const NORTH_ARROW_R = 54.5;
const CARDINAL_R = 68.0;
const MARKER_R = 96.0;
const MERGE_ANIM_DURATION_MS = 480;
const FORMATION_SHIFT_DURATION_MS = 280;

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(4)})`;
}

function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

/** Computes local slot positions around cluster icon center for 2..6+ heads */
function getClusterSlotPositions(count: number): SlotPos[] {
  if (count <= 1) {
    return [{ x: 0, y: 0, size: 10 }];
  }
  if (count === 2) {
    return [
      { x: -5.2, y: 0, size: 8.5 },
      { x: 5.2, y: 0, size: 8.5 },
    ];
  }
  if (count === 3) {
    return [0, 1, 2].map((i) => {
      const rad = ((-90 + i * 120) * Math.PI) / 180;
      return { x: Math.cos(rad) * 5.6, y: Math.sin(rad) * 5.2, size: 7.5 };
    });
  }
  if (count === 4) {
    return [0, 1, 2, 3].map((i) => {
      const rad = ((-45 + i * 90) * Math.PI) / 180;
      return { x: Math.cos(rad) * 6.0, y: Math.sin(rad) * 5.8, size: 7.2 };
    });
  }
  if (count === 5) {
    return [0, 1, 2, 3, 4].map((i) => {
      const rad = ((-90 + i * 72) * Math.PI) / 180;
      return { x: Math.cos(rad) * 6.8, y: Math.sin(rad) * 6.5, size: 6.5 };
    });
  }

  // 6 or 7+: 5 in outer circle + 6th centered inside
  const outer = [0, 1, 2, 3, 4].map((i) => {
    const rad = ((-90 + i * 72) * Math.PI) / 180;
    return { x: Math.cos(rad) * 7.6, y: Math.sin(rad) * 7.2, size: 6.2 };
  });
  outer.push({ x: 0, y: 0, size: 6.4 });
  return outer;
}

/**
 * Orders slots along the local compass tangent vector (normTx, normTy) so a player
 * approaching from a given side settles into the slot on that exact same side without crossing over.
 */
function getTangentOrderedSlots(count: number, normTx: number, normTy: number): SlotPos[] {
  const base = getClusterSlotPositions(count);
  if (count <= 1) return base;

  const project = (s: SlotPos) => s.x * normTx + s.y * normTy;

  if (count >= 6) {
    const outer = base.slice(0, 5).sort((a, b) => project(a) - project(b));
    return [...outer, base[5]];
  }

  return [...base].sort((a, b) => project(a) - project(b));
}

/** Draws an ellipse ring adapted to Pixel / Standard / Ultra quality tier */
function drawQualityEllipse(
  ctx: CanvasRenderingContext2D,
  radius: number,
  verticalScale: number,
  rgbaColor: string,
  quality: CompassQualityMode,
  primaryRing: boolean,
  lineWidth = 1.0,
) {
  const rx = radius;
  const ry = Math.max(6.0, radius * verticalScale);

  if (quality === 'pixel') {
    const steps = primaryRing ? 52 : 40;
    ctx.fillStyle = rgbaColor;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2.0;
      const px = Math.round((Math.cos(a) * rx) / 2.0) * 2;
      const py = Math.round((Math.sin(a) * ry) / 2.0) * 2;
      ctx.fillRect(px, py, 2, 2);
    }
    return;
  }

  if (quality === 'ultra') {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.strokeStyle = rgbaColor;
    ctx.lineWidth = lineWidth;
    if (primaryRing) {
      ctx.shadowColor = 'rgba(34, 211, 238, 0.55)';
      ctx.shadowBlur = 7;
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  const steps = primaryRing ? 144 : 104;
  ctx.fillStyle = rgbaColor;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2.0;
    const px = Math.round(Math.cos(a) * rx);
    const py = Math.round(Math.sin(a) * ry);
    ctx.fillRect(px, py, 1, 1);
  }
}

/** Draws chevron arrowhead adapted to Pixel / Standard / Ultra quality tier */
function drawVectorArrow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  angleDeg: number,
  rgbaColor: string,
  quality: CompassQualityMode,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((angleDeg * Math.PI) / 180);
  ctx.fillStyle = rgbaColor;

  if (quality === 'pixel') {
    ctx.fillRect(-1, -4, 2, 2);
    ctx.fillRect(-3, -2, 6, 2);
    ctx.fillRect(-4, 0, 2, 2);
    ctx.fillRect(2, 0, 2, 2);
    ctx.restore();
    return;
  }

  if (quality === 'ultra') {
    ctx.shadowColor = rgbaColor;
    ctx.shadowBlur = 4;
    ctx.beginPath();
    ctx.moveTo(0, -5.2);
    ctx.lineTo(4.2, 3.8);
    ctx.lineTo(0, 1.8);
    ctx.lineTo(-4.2, 3.8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.fillRect(-1, -5, 2, 2);
  ctx.fillRect(-1, -3, 2, 2);
  ctx.fillRect(-2, -2, 4, 2);
  ctx.fillRect(-3, 0, 6, 2);
  ctx.fillRect(-4, 1, 3, 2);
  ctx.fillRect(1, 1, 3, 2);
  ctx.fillRect(-4, 3, 2, 1);
  ctx.fillRect(2, 3, 2, 1);

  ctx.restore();
}

/** Port of SculkCompassHudRenderer#drawDemoHead */
function drawDemoHead(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  size: number,
  skinColor: string,
  hairColor: string,
  alpha: number,
) {
  const x0 = Math.trunc(cx - size / 2);
  ctx.fillStyle = `rgba(5, 9, 14, ${Math.max(20 / 255, alpha).toFixed(4)})`;
  ctx.fillRect(x0 - 1, topY - 1, size + 2, size + 2);

  ctx.fillStyle = skinColor;
  ctx.fillRect(x0, topY, size, size);

  ctx.fillStyle = hairColor;
  ctx.fillRect(x0, topY, size, 3);

  ctx.fillStyle = `rgba(11, 19, 27, ${alpha.toFixed(4)})`;
  ctx.fillRect(x0 + 2, topY + 5, 2, 2);
  ctx.fillRect(x0 + size - 4, topY + 5, 2, 2);
}

/** Draws a single shaded Sculk-palette silhouette head (with optional color morph during merge animation) */
function drawSculkSilhouetteHead(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  size: number,
  alpha: number,
  flashing: boolean,
  quality: CompassQualityMode,
  incomingAccentHex?: string,
  incomingMix = 0,
) {
  const half = size * 0.5;
  const x0 = quality === 'ultra' || incomingMix > 0 ? centerX - half : Math.round(centerX - half);
  const y0 = quality === 'ultra' || incomingMix > 0 ? centerY - half : Math.round(centerY - half);
  const rimAlpha = Math.max(0.18, Math.min(1, alpha));
  const fillAlpha = Math.max(0.14, alpha * 0.94);

  const rimColor = flashing
    ? `rgba(103, 232, 249, ${rimAlpha.toFixed(4)})`
    : `rgba(34, 211, 238, ${rimAlpha.toFixed(4)})`;
  const fillColor = `rgba(10, 25, 35, ${fillAlpha.toFixed(4)})`;
  const crownColor = `rgba(17, 94, 107, ${fillAlpha.toFixed(4)})`;
  const visorColor = `rgba(103, 232, 249, ${alpha.toFixed(4)})`;

  if (quality === 'ultra') {
    ctx.save();
    ctx.fillStyle = fillColor;
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(x0, y0, size, size, 1.4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = crownColor;
    ctx.fillRect(x0 + 0.6, y0 + 0.6, size - 1.2, Math.max(1.5, size * 0.3));

    if (incomingAccentHex && incomingMix > 0.02) {
      ctx.fillStyle = hexToRgba(incomingAccentHex, alpha * incomingMix * 0.72);
      ctx.fillRect(x0, y0, size, size);
    }

    const eyeY = y0 + size * 0.52;
    ctx.fillStyle = visorColor;
    ctx.fillRect(x0 + 1.4, eyeY, 1.4, 1.4);
    ctx.fillRect(x0 + size - 2.8, eyeY, 1.4, 1.4);
    ctx.restore();
    return;
  }

  ctx.fillStyle = rimColor;
  ctx.fillRect(x0 - 1, y0 - 1, size + 2, size + 2);
  ctx.fillStyle = fillColor;
  ctx.fillRect(x0, y0, size, size);
  ctx.fillStyle = crownColor;
  ctx.fillRect(x0, y0, size, Math.max(1, Math.floor(size / 3)));
  if (incomingAccentHex && incomingMix > 0.02) {
    ctx.fillStyle = hexToRgba(incomingAccentHex, alpha * incomingMix * 0.72);
    ctx.fillRect(x0, y0, size, size);
  }
  const eyeY = y0 + Math.max(2, Math.floor(size / 2));
  ctx.fillStyle = visorColor;
  ctx.fillRect(x0 + 1, eyeY, 1.4, 1.4);
  ctx.fillRect(x0 + size - 2.4, eyeY, 1.4, 1.4);
}

/**
 * Draws dynamic Sculk-palette silhouette heads representing 2, 3, 4, 5, 6 (5+1), or 7+ players,
 * animating any newly arrived head gliding in smoothly from its matching approach side.
 */
function drawGroupHeadCluster(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  members: ComputedMarker[],
  centroidBearing: number,
  clusterDeltaYaw: number,
  verticalFlatten: number,
  alpha: number,
  flashing: boolean,
  quality: CompassQualityMode,
  nowMs: number,
  animTracker: AnimationTrackerState,
  clusterKey: string,
) {
  const count = members.length;

  // Sort members monotonically by signed angular offset from centroid (-angle .. +angle)
  const orderedMembers = [...members].sort(
    (a, b) =>
      shortestSignedAngle(a.bearing, centroidBearing) -
      shortestSignedAngle(b.bearing, centroidBearing),
  );

  // Unit tangent vector along the 3D ellipse at clusterDeltaYaw in direction of increasing bearing
  const clusterRad = ((clusterDeltaYaw - 90.0) * Math.PI) / 180.0;
  const rawTx = -Math.sin(clusterRad);
  const rawTy = Math.cos(clusterRad) * verticalFlatten;
  const tLen = Math.hypot(rawTx, rawTy) || 1;
  const normTx = rawTx / tLen;
  const normTy = rawTy / tLen;

  const slots = getTangentOrderedSlots(count, normTx, normTy);

  const shiftAnim = animTracker.formationShifts.get(clusterKey);
  let shiftEase = 1;
  let prevSlots = slots;
  if (shiftAnim && shiftAnim.prevCount >= 1 && shiftAnim.prevCount !== count) {
    const rawT = (nowMs - shiftAnim.startTime) / shiftAnim.durationMs;
    if (rawT < 1) {
      shiftEase = easeOutCubic(rawT);
      prevSlots = getTangentOrderedSlots(shiftAnim.prevCount, normTx, normTy);
    }
  }

  const visibleHeadCount = Math.min(count, 6);
  const deferredJoins: { slotIdx: number; anim: MergeAnimEntry }[] = [];

  for (let i = 0; i < visibleHeadCount; i++) {
    const member = orderedMembers[i];
    const anim = animTracker.mergeAnims.get(member.bot.id);
    if (anim && nowMs - anim.startTime < anim.durationMs) {
      deferredJoins.push({ slotIdx: i, anim });
      continue;
    }

    const target = slots[i];
    const from = prevSlots[Math.min(i, prevSlots.length - 1)] ?? target;
    const x = cx + from.x + (target.x - from.x) * shiftEase;
    const y = cy + from.y + (target.y - from.y) * shiftEase;
    const size = from.size + (target.size - from.size) * shiftEase;
    drawSculkSilhouetteHead(ctx, x, y, size, alpha, flashing, quality);
  }

  for (let i = 6; i < count; i++) {
    const member = orderedMembers[i];
    const anim = animTracker.mergeAnims.get(member.bot.id);
    if (anim && nowMs - anim.startTime < anim.durationMs) {
      deferredJoins.push({ slotIdx: 5, anim });
    }
  }

  for (const join of deferredJoins) {
    const rawT = Math.max(0, Math.min(1, (nowMs - join.anim.startTime) / join.anim.durationMs));
    const ease = easeOutCubic(rawT);
    const target = slots[join.slotIdx];

    // Glide seamlessly inward from the outer edge of the 5° zone along the true approach side
    const travelPx = 12.5 * (1.0 - ease);
    const arcLift = Math.sin(rawT * Math.PI) * -2.6;
    const drawX = cx + target.x + normTx * join.anim.entrySign * travelPx;
    const drawY = cy + target.y + normTy * join.anim.entrySign * travelPx + arcLift;

    const headSize = target.size + (10.5 - target.size) * (1.0 - ease);
    const incomingMix = Math.max(0, 1.0 - ease * 1.15);

    if (rawT < 0.82) {
      const ghostX = cx + target.x + normTx * join.anim.entrySign * (travelPx + 5.0 * (1 - rawT));
      const ghostY = cy + target.y + normTy * join.anim.entrySign * (travelPx + 5.0 * (1 - rawT));
      drawSculkSilhouetteHead(
        ctx,
        ghostX,
        ghostY,
        headSize * 0.9,
        alpha * 0.28 * (1 - rawT),
        true,
        quality,
      );
    }

    drawSculkSilhouetteHead(
      ctx,
      drawX,
      drawY,
      headSize,
      alpha,
      true,
      quality,
      join.anim.playerColor,
      incomingMix,
    );

    if (rawT >= 0.58) {
      const ringT = (rawT - 0.58) / 0.42;
      const ringR = 3.2 + ringT * 8.0;
      const ringAlpha = alpha * (1.0 - ringT) * 0.85;
      ctx.save();
      ctx.strokeStyle = `rgba(103, 232, 249, ${ringAlpha.toFixed(4)})`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(cx + target.x, cy + target.y, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 7+ players: compact numeric badge overlaid at top-right corner of the 5+1 circle
  if (count >= 7) {
    const badgeText = String(count);
    let badgeBounce = 1.0;
    for (let i = 6; i < count; i++) {
      const anim = animTracker.mergeAnims.get(orderedMembers[i].bot.id);
      if (anim) {
        const rawT = (nowMs - anim.startTime) / anim.durationMs;
        if (rawT > 0.55 && rawT < 1.0) {
          badgeBounce = 1.0 + Math.sin(((rawT - 0.55) / 0.45) * Math.PI) * 0.28;
        }
      }
    }

    ctx.save();
    ctx.font = 'bold 7.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    const textW = ctx.measureText(badgeText).width;
    const bw = Math.max(9.5, Math.ceil(textW + 4.5));
    const bh = 9.5;
    const bx = Math.round(cx + 6.5);
    const by = Math.round(cy - 11.5);

    ctx.translate(bx + bw * 0.5, by + bh * 0.5);
    ctx.scale(badgeBounce, badgeBounce);
    ctx.translate(-(bx + bw * 0.5), -(by + bh * 0.5));

    ctx.fillStyle = `rgba(34, 211, 238, ${alpha.toFixed(4)})`;
    ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    ctx.fillStyle = `rgba(5, 9, 14, ${alpha.toFixed(4)})`;
    ctx.fillRect(bx, by, bw, bh);

    ctx.fillStyle = `rgba(103, 232, 249, ${alpha.toFixed(4)})`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, bx + bw * 0.5, by + bh * 0.52);
    ctx.restore();
  }
}

/** Draws the inner Sculk orbital disc adapted across Pixel / Standard / Ultra quality */
function drawSculkOrbitalDisc(
  ctx: CanvasRenderingContext2D,
  radius: number,
  verticalScale: number,
  bgOpacity: number,
  cameraBearing: number,
  flashing: boolean,
  quality: CompassQualityMode,
  focusProgress: number,
) {
  const rx = Math.round(radius);
  const ry = Math.max(8, Math.round(radius * verticalScale));

  // Single ease-driven pulse ring: expands out from INNER_R on hold and retracts smoothly back inside on release
  if (focusProgress > 0.005) {
    const auraR = radius + 11.5 * focusProgress;
    const crestBoost = Math.sin(focusProgress * Math.PI) * 0.24;
    const auraAlpha = Math.min(0.88, focusProgress * 0.62 + crestBoost);
    drawQualityEllipse(
      ctx,
      auraR,
      verticalScale,
      `rgba(34, 211, 238, ${auraAlpha.toFixed(4)})`,
      quality,
      false,
      quality === 'ultra' ? 1.45 : 1.0,
    );
  }

  if (quality === 'ultra') {
    ctx.save();
    ctx.scale(1, verticalScale);
    const haloGrad = ctx.createRadialGradient(0, 0, radius * 0.72, 0, 0, radius + 12 + focusProgress * 6);
    haloGrad.addColorStop(0, 'rgba(20, 184, 166, 0.00)');
    const haloMidAlpha = (flashing ? 0.24 : 0.18) + focusProgress * 0.18;
    haloGrad.addColorStop(0.68, `rgba(34, 211, 238, ${Math.min(0.55, haloMidAlpha).toFixed(4)})`);
    haloGrad.addColorStop(1, 'rgba(20, 184, 166, 0.00)');
    ctx.fillStyle = haloGrad;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 12 + focusProgress * 6, 0, Math.PI * 2);
    ctx.fill();

    const maxAlpha = Math.max(0.15, Math.min(0.95, bgOpacity * 0.88));
    const discGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, radius);
    discGrad.addColorStop(0, `rgba(6, 13, 20, ${maxAlpha.toFixed(4)})`);
    discGrad.addColorStop(0.75, `rgba(9, 20, 30, ${maxAlpha.toFixed(4)})`);
    discGrad.addColorStop(1, `rgba(13, 31, 44, ${Math.min(0.96, maxAlpha + 0.06).toFixed(4)})`);
    ctx.fillStyle = discGrad;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else {
    if (quality === 'standard') {
      drawQualityEllipse(ctx, radius + 3.0, verticalScale, 'rgba(20, 184, 166, 0.0706)', 'standard', false);
      drawQualityEllipse(ctx, radius + 1.5, verticalScale, 'rgba(20, 184, 166, 0.1490)', 'standard', false);
    }

    const maxBgAlpha = Math.max(30, Math.min(240, Math.round(bgOpacity * 224.0))) / 255.0;
    const rowStep = quality === 'pixel' ? 2 : 1;
    for (let dy = -ry; dy <= ry; dy += rowStep) {
      const normY = dy / ry;
      const radial = Math.abs(normY);
      const rawHalfW = Math.round(Math.sqrt(Math.max(0.0, 1.0 - normY * normY)) * rx);
      const halfW = quality === 'pixel' ? Math.round(rawHalfW / 2.0) * 2 : rawHalfW;
      if (halfW > 0) {
        const r = Math.round(6 + radial * (7 + focusProgress * 4));
        const g = Math.round(13 + radial * (18 + focusProgress * 12));
        const b = Math.round(20 + radial * (24 + focusProgress * 14));
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${maxBgAlpha.toFixed(4)})`;
        ctx.fillRect(-halfW, dy, halfW * 2, rowStep);
      }
    }
  }

  const innerTrackAlpha = (quality === 'ultra' ? 0.38 : 0.2706) + focusProgress * 0.22;
  drawQualityEllipse(
    ctx,
    radius - 3.0,
    verticalScale,
    `rgba(20, 184, 166, ${Math.min(0.85, innerTrackAlpha).toFixed(4)})`,
    quality,
    false,
    0.85,
  );

  const rimColor =
    flashing || focusProgress > 0.35
      ? `rgba(103, 232, 249, ${Math.min(1, 0.88 + focusProgress * 0.12).toFixed(4)})`
      : 'rgba(34, 211, 238, 0.88)';
  drawQualityEllipse(
    ctx,
    radius,
    verticalScale,
    rimColor,
    quality,
    true,
    quality === 'ultra' ? 1.35 + focusProgress * 0.25 : 1.0,
  );

  for (let deg = 0; deg < 360; deg += 15) {
    const isNorth = deg === 0;
    const isMajor = deg % 45 === 0;
    const relDeg = deg - cameraBearing;
    const rad = ((relDeg - 90.0) * Math.PI) / 180.0;
    const rMid = radius - (isMajor ? 3.8 : 2.6);
    const tx = Math.cos(rad) * rMid;
    const ty = Math.sin(rad) * rMid * verticalScale;

    const tickColor = isNorth
      ? 'rgba(34, 211, 238, 0.96)'
      : isMajor
        ? 'rgba(214, 207, 190, 0.65)'
        : 'rgba(103, 232, 249, 0.30)';

    if (quality === 'pixel') {
      const px = Math.round(tx / 2.0) * 2;
      const py = Math.round(ty / 2.0) * 2;
      const sz = isMajor ? 2 : 1;
      ctx.fillStyle = tickColor;
      ctx.fillRect(px - sz, py - sz, sz * 2, sz * 2);
    } else {
      ctx.save();
      ctx.translate(tx, ty);
      ctx.scale(1.0, Math.max(0.32, verticalScale));
      ctx.rotate((relDeg * Math.PI) / 180.0);
      const halfLen = isMajor ? 3 : 2;
      ctx.fillStyle = tickColor;
      if (quality === 'ultra') {
        ctx.fillRect(-0.7, -halfLen, 1.4, halfLen * 2);
      } else {
        ctx.fillRect(-1, -halfLen, 2, halfLen * 2);
      }
      ctx.restore();
    }
  }
}

/** Port of Minecraft Font shadow + crisp text */
function drawShadowText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  shadowAlpha = 0.85,
) {
  ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha.toFixed(3)})`;
  ctx.fillText(text, x + 1, y + 1);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

/** Synchronizes cluster entry transitions & returns true if any merge/shift animation is currently active */
function syncClusterAnimations(
  displayItems: CompassDisplayItem[],
  animTracker: AnimationTrackerState,
  nowMs: number,
): boolean {
  const nextMemberState = new Map<string, { bearing: number; inGroup: boolean; groupSize: number }>();

  for (const item of displayItems) {
    if (item.kind === 'single') {
      nextMemberState.set(item.marker.bot.id, {
        bearing: item.bearing,
        inGroup: false,
        groupSize: 1,
      });
      continue;
    }

    let maxPrevGroupSize = 0;
    let existingMembersFound = 0;
    const newlyJoined: ComputedMarker[] = [];

    for (const member of item.members) {
      const prev = animTracker.prevMemberState.get(member.bot.id);
      if (prev && prev.inGroup) {
        existingMembersFound++;
        if (prev.groupSize > maxPrevGroupSize) maxPrevGroupSize = prev.groupSize;
      } else if (animTracker.initialized) {
        newlyJoined.push(member);
      }
      nextMemberState.set(member.bot.id, {
        bearing: member.bearing,
        inGroup: true,
        groupSize: item.count,
      });
    }

    if (animTracker.initialized && newlyJoined.length > 0) {
      const movedDistances = newlyJoined.map((m) => {
        const prev = animTracker.prevMemberState.get(m.bot.id);
        return prev ? Math.abs(shortestSignedAngle(m.bearing, prev.bearing)) : 999;
      });
      const maxMoved = Math.max(...movedDistances);

      if (existingMembersFound > 0 && maxPrevGroupSize >= 2 && maxPrevGroupSize !== item.count) {
        animTracker.formationShifts.set(item.id, {
          prevCount: maxPrevGroupSize,
          startTime: nowMs,
          durationMs: FORMATION_SHIFT_DURATION_MS,
        });
      } else if (existingMembersFound === 0 && newlyJoined.length >= 2 && maxMoved > 0.25) {
        // 1 -> N merge: stationary anchor slides cleanly from center (prevCount: 1) into its pair slot
        animTracker.formationShifts.set(item.id, {
          prevCount: 1,
          startTime: nowMs,
          durationMs: FORMATION_SHIFT_DURATION_MS,
        });
      }

      newlyJoined.forEach((m, idx) => {
        const moved = movedDistances[idx];
        // Skip outer swoop for stationary anchor when another player walked into its sector
        if (existingMembersFound === 0 && newlyJoined.length >= 2 && maxMoved > 0.25 && moved < maxMoved * 0.35) {
          return;
        }

        const prev = animTracker.prevMemberState.get(m.bot.id);
        const refBearing = prev ? prev.bearing : m.bearing;
        const signedOffset = shortestSignedAngle(refBearing, item.centroidBearing);
        const entrySign: -1 | 1 =
          Math.abs(signedOffset) > 0.05
            ? signedOffset >= 0
              ? 1
              : -1
            : m.bot.id.charCodeAt(m.bot.id.length - 1) % 2 === 0
              ? 1
              : -1;

        animTracker.mergeAnims.set(m.bot.id, {
          botId: m.bot.id,
          entrySign,
          startTime: nowMs,
          durationMs: MERGE_ANIM_DURATION_MS,
          playerColor: m.bot.color,
          hairColor: m.bot.hairColor,
        });
      });
    }
  }

  for (const [id, anim] of animTracker.mergeAnims.entries()) {
    if (nowMs - anim.startTime >= anim.durationMs || !nextMemberState.get(id)?.inGroup) {
      animTracker.mergeAnims.delete(id);
    }
  }
  for (const [key, shift] of animTracker.formationShifts.entries()) {
    if (nowMs - shift.startTime >= shift.durationMs) {
      animTracker.formationShifts.delete(key);
    }
  }

  animTracker.initialized = true;
  animTracker.prevMemberState = nextMemberState;

  return animTracker.mergeAnims.size > 0 || animTracker.formationShifts.size > 0;
}

function renderModCompassFrame(
  canvas: HTMLCanvasElement,
  cameraBearing: number,
  effectiveTiltDeg: number,
  displayItems: CompassDisplayItem[],
  settings: CompassSettings,
  nowMs: number,
  animTracker: AnimationTrackerState,
  focusProgress: number,
) {
  const quality: CompassQualityMode = settings.qualityMode ?? 'standard';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scaleFactor = quality === 'ultra' ? dpr * 2.0 : quality === 'pixel' ? 1.0 : dpr * 1.5;
  const pxW = Math.round(LOGICAL_WIDTH * scaleFactor);
  const pxH = Math.round(LOGICAL_HEIGHT * scaleFactor);

  if (canvas.width !== pxW || canvas.height !== pxH) {
    canvas.width = pxW;
    canvas.height = pxH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, pxW, pxH);

  ctx.save();
  ctx.scale(scaleFactor, scaleFactor);
  ctx.translate(LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5);
  ctx.imageSmoothingEnabled = quality === 'ultra';
  if (quality === 'ultra') {
    ctx.imageSmoothingQuality = 'high';
  }

  const verticalFlatten = Math.cos((effectiveTiltDeg * Math.PI) / 180.0);
  const anyFlashing = displayItems.some((item) => item.isFlashing);

  drawSculkOrbitalDisc(
    ctx,
    INNER_R,
    verticalFlatten,
    settings.bgOpacity,
    cameraBearing,
    anyFlashing,
    quality,
    focusProgress,
  );

  const dotY = Math.round(-INNER_R * verticalFlatten);
  if (quality === 'pixel') {
    ctx.fillStyle = 'rgba(34, 211, 238, 1.0)';
    ctx.fillRect(-2, dotY - 2, 4, 4);
  } else {
    ctx.fillStyle = quality === 'ultra' ? 'rgba(34, 211, 238, 0.35)' : 'rgba(34, 211, 238, 0.2196)';
    ctx.fillRect(-2, dotY - 2, 4, 4);
    ctx.fillStyle = 'rgba(103, 232, 249, 1.0)';
    ctx.fillRect(-1, dotY - 1, 2, 2);
  }

  if (settings.northArrowOpacity > 0.01) {
    const trackAlpha = Math.max(4, Math.min(70, Math.round(settings.northArrowOpacity * 40.0))) / 255.0;
    drawQualityEllipse(
      ctx,
      NORTH_ARROW_R,
      verticalFlatten,
      `rgba(34, 211, 238, ${trackAlpha.toFixed(4)})`,
      quality,
      false,
      0.9,
    );

    const northRelDeg = -cameraBearing;
    const northRad = ((northRelDeg - 90.0) * Math.PI) / 180.0;
    const nax = Math.cos(northRad) * NORTH_ARROW_R;
    const nay = Math.sin(northRad) * NORTH_ARROW_R * verticalFlatten;
    const arrowAlpha = Math.max(8, Math.min(255, Math.round(settings.northArrowOpacity * 255.0))) / 255.0;
    drawVectorArrow(ctx, nax, nay, northRelDeg, `rgba(34, 211, 238, ${arrowAlpha.toFixed(4)})`, quality);
  }

  ctx.font = 'bold 9.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  const cardinals = getCardinalPoints(settings.locale);
  for (const point of cardinals) {
    const relDeg = point.deg - cameraBearing;
    const rad = ((relDeg - 90.0) * Math.PI) / 180.0;
    const cx = Math.round(Math.cos(rad) * CARDINAL_R);
    const cy = Math.round(Math.sin(rad) * CARDINAL_R * verticalFlatten);

    const color = point.isNorth ? '#22D3EE' : point.isPrimary ? '#D6CFBE' : '#6B8E9B';
    drawShadowText(ctx, point.label, cx, cy, color, 0.9);
  }

  const roundedDeg = Math.round(normalizeAngle360(cameraBearing)) % 360;
  const dirLabel = getDirectionLabel(cameraBearing, settings.locale);
  const sep = ' · ';
  const degText = `${String(roundedDeg).padStart(3, '0')}°`;

  drawVectorArrow(ctx, 0.0, -9.0, 0.0, '#22D3EE', quality);

  ctx.font = 'bold 9.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  const dirW = ctx.measureText(dirLabel).width;
  const sepW = ctx.measureText(sep).width;
  const degW = ctx.measureText(degText).width;
  const totalW = dirW + sepW + degW;
  const startX = -totalW * 0.5;

  drawShadowText(ctx, dirLabel, startX, -1, '#22D3EE', 0.9);
  drawShadowText(ctx, sep, startX + dirW, -1, '#3E6373', 0.9);
  drawShadowText(ctx, degText, startX + dirW + sepW, -1, '#D6CFBE', 0.9);

  ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'center';

  for (const item of displayItems) {
    let combinedAlpha = item.fovAlpha * item.decayAlpha;
    if (combinedAlpha <= 0.02) continue;

    if (item.isFlashing) {
      const pulse = 0.55 + 0.45 * Math.sin(((nowMs % 280) / 280) * Math.PI * 2.0);
      combinedAlpha = Math.min(1.0, combinedAlpha * pulse);
    }

    const rad = ((item.deltaYaw - 90.0) * Math.PI) / 180.0;
    const mx = Math.round(Math.cos(rad) * MARKER_R);
    const my = Math.round(Math.sin(rad) * MARKER_R * verticalFlatten);

    if (item.kind === 'single') {
      const m = item.marker;
      if (item.isAnonymousIps) {
        const sculkAccent = item.isFlashing
          ? `rgba(103, 232, 249, ${combinedAlpha.toFixed(4)})`
          : `rgba(34, 211, 238, ${combinedAlpha.toFixed(4)})`;
        const ipsText = `rgba(103, 232, 249, ${combinedAlpha.toFixed(4)})`;

        drawSculkSilhouetteHead(ctx, mx, my - 10, 11.5, combinedAlpha, item.isFlashing, quality);
        const tag = `ИПС ${Math.round(m.distance)}м`;
        drawShadowText(ctx, tag, mx, my - 2, ipsText, combinedAlpha * 0.9);
        drawVectorArrow(ctx, mx, my + 12.0, item.deltaYaw, sculkAccent, quality);
      } else {
        const accentRgba = hexToRgba(m.bot.color, combinedAlpha);
        const hairRgba = hexToRgba(m.bot.hairColor, combinedAlpha);
        const textRgba = `rgba(230, 241, 245, ${combinedAlpha.toFixed(4)})`;

        drawDemoHead(ctx, mx, my - 16, 12, accentRgba, hairRgba, combinedAlpha);
        const tag = `${m.bot.name} ${Math.round(m.distance)}м`;
        drawShadowText(ctx, tag, mx, my - 2, textRgba, combinedAlpha * 0.9);
        drawVectorArrow(ctx, mx, my + 12.0, item.deltaYaw, accentRgba, quality);
      }
    } else {
      const sculkAccent = item.isFlashing
        ? `rgba(103, 232, 249, ${combinedAlpha.toFixed(4)})`
        : `rgba(34, 211, 238, ${combinedAlpha.toFixed(4)})`;
      const groupText = `rgba(103, 232, 249, ${combinedAlpha.toFixed(4)})`;

      drawGroupHeadCluster(
        ctx,
        mx,
        my - 13,
        item.members,
        item.centroidBearing,
        item.deltaYaw,
        verticalFlatten,
        combinedAlpha,
        item.isFlashing,
        quality,
        nowMs,
        animTracker,
        item.id,
      );
      drawShadowText(ctx, item.label, mx, my - 1, groupText, combinedAlpha * 0.9);
      drawVectorArrow(ctx, mx, my + 12.0, item.deltaYaw, sculkAccent, quality);
    }
  }

  ctx.restore();
}

export const SculkCompass3D: React.FC<SculkCompass3DProps> = ({
  cameraYaw,
  cameraPitch,
  markers,
  settings,
  maxScale,
  focusProgress = 0,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animTrackerRef = useRef<AnimationTrackerState>({
    initialized: false,
    prevMemberState: new Map(),
    mergeAnims: new Map(),
    formationShifts: new Map(),
  });

  const displayItems = clusterCompassMarkers(
    markers,
    cameraYaw,
    settings,
    CLUSTER_THRESHOLD_DEG,
    focusProgress,
  );
  const effectiveTiltDeg = computeEffectiveTiltDeg(settings, cameraPitch);
  const hasFlashing = displayItems.some((item) => item.isFlashing);

  const latestRef = useRef({
    cameraYaw,
    cameraPitch,
    markers,
    settings,
    focusProgress,
  });
  latestRef.current = { cameraYaw, cameraPitch, markers, settings, focusProgress };

  useEffect(() => {
    if (!settings.enabled || !canvasRef.current) return;

    const nowMs = Date.now();
    const hasMergeAnim = syncClusterAnimations(displayItems, animTrackerRef.current, nowMs);

    renderModCompassFrame(
      canvasRef.current,
      cameraYaw,
      effectiveTiltDeg,
      displayItems,
      settings,
      nowMs,
      animTrackerRef.current,
      focusProgress,
    );

    if (!hasFlashing && !hasMergeAnim) {
      return;
    }

    let rafId = 0;
    const tick = () => {
      if (!canvasRef.current) return;
      const cur = latestRef.current;
      const curItems = clusterCompassMarkers(
        cur.markers,
        cur.cameraYaw,
        cur.settings,
        CLUSTER_THRESHOLD_DEG,
        cur.focusProgress,
      );
      const curTilt = computeEffectiveTiltDeg(cur.settings, cur.cameraPitch);
      const tNow = Date.now();

      let anyAnimActive = false;
      for (const [id, anim] of animTrackerRef.current.mergeAnims.entries()) {
        if (tNow - anim.startTime < anim.durationMs) {
          anyAnimActive = true;
        } else {
          animTrackerRef.current.mergeAnims.delete(id);
        }
      }
      for (const [key, shift] of animTrackerRef.current.formationShifts.entries()) {
        if (tNow - shift.startTime < shift.durationMs) {
          anyAnimActive = true;
        } else {
          animTrackerRef.current.formationShifts.delete(key);
        }
      }

      renderModCompassFrame(
        canvasRef.current,
        cur.cameraYaw,
        curTilt,
        curItems,
        cur.settings,
        tNow,
        animTrackerRef.current,
        cur.focusProgress,
      );

      if (anyAnimActive || curItems.some((it) => it.isFlashing)) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  });

  if (!settings.enabled) {
    return null;
  }

  const effectiveScale = maxScale !== undefined ? Math.min(settings.scale, maxScale) : settings.scale;

  return (
    <div
      className="relative flex flex-col items-center justify-center select-none pointer-events-none"
      style={{
        transform: `scale(${effectiveScale})`,
        transformOrigin: 'center center',
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: `${LOGICAL_WIDTH}px`,
          height: `${LOGICAL_HEIGHT}px`,
          imageRendering: settings.qualityMode === 'pixel' ? 'pixelated' : 'auto',
        }}
      />
    </div>
  );
};
