import type {
  BotPlayer,
  CardinalLocale,
  CompassDisplayItem,
  CompassSettings,
  ComputedMarker,
  DetectionRecord,
  GroupCompassDisplayItem,
} from '../types/compass';

export interface CardinalPoint {
  deg: number;
  label: string;
  isPrimary: boolean;
  isNorth: boolean;
}

const CARDINAL_SETS: Record<CardinalLocale, string[]> = {
  ru: ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'],
  en: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
  dual: ['С·N', 'СВ·NE', 'В·E', 'ЮВ·SE', 'Ю·S', 'ЮЗ·SW', 'З·W', 'СЗ·NW'],
};

/** 6-degree smooth transition band (within 5-7 deg) at the FOV edge */
const FOV_EDGE_FEATHER_DEG = 6;

/** Angular proximity threshold in degrees for grouping targets into "Группа" */
export const CLUSTER_THRESHOLD_DEG = 5.0;

/** Default normalized screen anchor (centered horizontally, directly above hotbar) */
export const DEFAULT_HUD_X = 0.5;
export const DEFAULT_HUD_Y = 0.74;

/** Super-Concentration constants: -25% FOV, 3x range, 2.0s Ease-In fade-out */
export const SUPER_FOCUS_FOV_FACTOR = 0.75;
export const SUPER_FOCUS_RANGE_MULT = 3;
export const SUPER_FOCUS_FADE_OUT_MS = 2000;

export interface SuperFocusContext {
  /** Smooth 0..1 visual transition progress */
  focusProgress: number;
  /** True while Super-Concentration is enabled and actively held */
  isHeld: boolean;
  /** Elapsed ms since focus release (null when held or idle) */
  farFadeElapsedMs: number | null;
}

export function getEffectiveFov(settings: CompassSettings): number {
  return settings.fovMode === 'auto' ? settings.gameClientFov : settings.manualFov;
}

/** Smoothly zooms effective FOV down by 25% when focusProgress approaches 1.0 */
export function computeFocusEffectiveFov(settings: CompassSettings, focusProgress = 0): number {
  const baseFov = getEffectiveFov(settings);
  const clamped = Math.max(0, Math.min(1, focusProgress));
  return baseFov * (1 - (1 - SUPER_FOCUS_FOV_FACTOR) * clamped);
}

/** Ease-In fade-out curve (alpha = 1 - t^3): starts gently and accelerates smoothly to 0 over durationMs */
export function computeEaseInFadeMultiplier(
  elapsedMs: number | null,
  durationMs = SUPER_FOCUS_FADE_OUT_MS,
): number {
  if (elapsedMs === null || elapsedMs < 0) return 0;
  const t = Math.max(0, Math.min(1, elapsedMs / Math.max(1, durationMs)));
  return Math.max(0, 1 - Math.pow(t, 3));
}

export function formatKeyCodeLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num${code.slice(6)}`;
  const map: Record<string, string> = {
    Space: 'Space',
    ShiftLeft: 'LShift',
    ShiftRight: 'RShift',
    ControlLeft: 'LCtrl',
    ControlRight: 'RCtrl',
    AltLeft: 'LAlt',
    AltRight: 'RAlt',
    Tab: 'Tab',
    CapsLock: 'Caps',
    Backquote: '~',
    Minus: '-',
    Equal: '=',
  };
  return map[code] ?? code;
}

export function easeInCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped * clamped * clamped;
}

export function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

export function easeInOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

/**
 * Computes effective compass 3D tilt:
 * - Manual mode: fixed settings.tiltDeg (50-65 deg).
 * - Dynamic mode:
 *   - Looking up at -10 deg or higher (pitch <= -10): capped at maximum 65 deg.
 *   - Horizon (pitch = 0): settings.tiltDeg (default 56 deg).
 *   - Looking down (pitch -> +75..+80 deg): flattens smoothly down to 30 deg.
 */
export function computeEffectiveTiltDeg(settings: CompassSettings, cameraPitchDeg: number): number {
  const minBase = 50;
  const maxTilt = 65;
  const minDownTilt = 30;
  const base = Math.max(minBase, Math.min(maxTilt, settings.tiltDeg));
  if (settings.tiltMode === 'manual') {
    return base;
  }

  if (cameraPitchDeg <= -10) {
    return maxTilt;
  }
  if (cameraPitchDeg < 0) {
    const t = -cameraPitchDeg / 10;
    return base + t * (maxTilt - base);
  }
  const t = Math.min(1, cameraPitchDeg / 75);
  return base - t * (base - minDownTilt);
}

export function normalizeAngle360(deg: number): number {
  const mod = deg % 360;
  return mod < 0 ? mod + 360 : mod;
}

/**
 * Signed angular difference from cameraYaw to targetBearing in range [-180, 180].
 * Positive = target is to the right of camera center; negative = to the left.
 */
export function shortestSignedAngle(targetDeg: number, cameraDeg: number): number {
  let diff = normalizeAngle360(targetDeg - cameraDeg);
  if (diff > 180) {
    diff -= 360;
  }
  return diff;
}

export function computeFovAlpha(
  absDeltaDeg: number,
  effectiveFov: number,
  fovOcclusionEnabled: boolean,
): number {
  if (!fovOcclusionEnabled) return 1;
  const halfFov = effectiveFov / 2;
  const fadeOuter = halfFov + FOV_EDGE_FEATHER_DEG / 2;
  const fadeInner = halfFov - FOV_EDGE_FEATHER_DEG / 2;
  if (absDeltaDeg <= fadeInner) return 0;
  if (absDeltaDeg >= fadeOuter) return 1;
  return (absDeltaDeg - fadeInner) / FOV_EDGE_FEATHER_DEG;
}

/**
 * Computes Minecraft-aligned bearing (0° = North/-Z, 90° = East/+X, 180° = South/+Z, 270° = West/-X)
 * and planar distance in blocks from observer (selfX, selfZ) to target (tx, tz).
 */
export function computeBearingAndDistance(
  tx: number,
  tz: number,
  selfX = 0,
  selfZ = 0,
): { bearing: number; distance: number } {
  const dx = tx - selfX;
  const dz = tz - selfZ;
  const distance = Math.hypot(dx, dz);
  const rad = Math.atan2(dx, -dz);
  const bearing = normalizeAngle360((rad * 180) / Math.PI);
  return { bearing, distance };
}

export function getCardinalPoints(locale: CardinalLocale): CardinalPoint[] {
  const labels = CARDINAL_SETS[locale];
  return labels.map((label, idx) => ({
    deg: idx * 45,
    label,
    isPrimary: idx % 2 === 0,
    isNorth: idx === 0,
  }));
}

export function getDirectionLabel(deg: number, locale: CardinalLocale): string {
  const normalized = normalizeAngle360(deg);
  const index = Math.round(normalized / 45) % 8;
  return CARDINAL_SETS[locale][index];
}

export function formatCountdown(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function computeMarkers(
  bots: BotPlayer[],
  detections: Record<string, DetectionRecord>,
  cameraYaw: number,
  simTime: number,
  settings: CompassSettings,
  selfX = 0,
  selfZ = 0,
  focusCtx?: SuperFocusContext,
): ComputedMarker[] {
  const result: ComputedMarker[] = [];
  const focusProgress = focusCtx?.focusProgress ?? 0;
  const effectiveFov = computeFocusEffectiveFov(settings, focusProgress);
  const halfFov = effectiveFov / 2;
  const maxFocusResetDistance = settings.resetDistance * SUPER_FOCUS_RANGE_MULT;

  for (const bot of bots) {
    const record = detections[bot.id];
    if (!record) continue;

    const { bearing, distance } = computeBearingAndDistance(bot.x, bot.z, selfX, selfZ);
    const remainingMs = record.expiresAt - simTime;
    if (remainingMs <= 0 || distance >= maxFocusResetDistance) {
      continue;
    }

    const isDistantTarget = distance >= settings.resetDistance;
    let farFadeAlpha = 1;

    if (isDistantTarget) {
      if (!focusCtx) {
        continue;
      }
      if (focusCtx.isHeld) {
        farFadeAlpha = 1;
      } else {
        farFadeAlpha = computeEaseInFadeMultiplier(focusCtx.farFadeElapsedMs);
      }
      if (farFadeAlpha <= 0.01) {
        continue;
      }
    }

    const solidRemainingMs = Math.max(0, record.solidUntil - simTime);
    const isInSolidWindow = solidRemainingMs > 0;
    let timeDecayAlpha = 1;

    if (!isInSolidWindow) {
      const fadeSpan = Math.max(1, record.expiresAt - record.solidUntil);
      const fadeElapsed = simTime - record.solidUntil;
      timeDecayAlpha = Math.max(0, Math.min(1, 1 - fadeElapsed / fadeSpan));
    }

    const decayAlpha = timeDecayAlpha * farFadeAlpha;
    if (decayAlpha <= 0.01) {
      continue;
    }

    const deltaYaw = shortestSignedAngle(bearing, cameraYaw);
    const absDelta = Math.abs(deltaYaw);
    const fovAlpha = computeFovAlpha(absDelta, effectiveFov, settings.fovOcclusionEnabled);
    const inFov = settings.fovOcclusionEnabled && absDelta <= halfFov;
    const isFlashing = simTime < record.flashUntil;
    const visibleOnCompass = fovAlpha > 0.01;

    result.push({
      bot,
      record,
      bearing,
      deltaYaw,
      distance,
      inFov,
      fovAlpha,
      isFlashing,
      visibleOnCompass,
      decayAlpha,
      isInSolidWindow,
      remainingMs,
      solidRemainingMs,
      isAnonymousIps: isDistantTarget,
      farFadeAlpha,
    });
  }

  return result;
}

/**
 * Single-pass circular greedy angular clustering (5° sector rule):
 * When 2+ active markers lie within 5° bearing of the cluster seed/anchor (handling 0°/360° wrap),
 * they merge into a dynamic "Группа (N) min–maxм" cluster evaluated cleanly against FOV.
 */
export function clusterCompassMarkers(
  markers: ComputedMarker[],
  cameraYaw: number,
  settings: CompassSettings,
  thresholdDeg = CLUSTER_THRESHOLD_DEG,
  focusProgress = 0,
): CompassDisplayItem[] {
  const active = markers
    .filter((m) => m.decayAlpha > 0.01)
    .sort((a, b) => a.bearing - b.bearing);

  if (active.length === 0) return [];

  const groups: ComputedMarker[][] = [];
  for (const marker of active) {
    const lastGroup = groups[groups.length - 1];
    if (!lastGroup) {
      groups.push([marker]);
      continue;
    }

    const seed = lastGroup[0];
    if (Math.abs(shortestSignedAngle(marker.bearing, seed.bearing)) <= thresholdDeg) {
      lastGroup.push(marker);
    } else {
      groups.push([marker]);
    }
  }

  // Merge wrap-around across North (358°..2°) if seam distance fits within thresholdDeg
  if (groups.length > 1) {
    const firstGroup = groups[0];
    const lastGroup = groups[groups.length - 1];
    const firstSeed = firstGroup[0].bearing;
    const lastTail = lastGroup[lastGroup.length - 1].bearing;
    const lastSeed = lastGroup[0].bearing;

    if (
      Math.abs(shortestSignedAngle(firstSeed, lastSeed)) <= thresholdDeg &&
      Math.abs(shortestSignedAngle(firstGroup[firstGroup.length - 1].bearing, lastTail)) <=
        thresholdDeg * 1.5
    ) {
      firstGroup.unshift(...lastGroup);
      groups.pop();
    }
  }

  const effectiveFov = computeFocusEffectiveFov(settings, focusProgress);
  const displayItems: CompassDisplayItem[] = [];

  for (const members of groups) {
    if (members.length === 1) {
      const m = members[0];
      if (m.fovAlpha * m.decayAlpha <= 0.02) continue;
      displayItems.push({
        kind: 'single',
        id: m.bot.id,
        marker: m,
        bearing: m.bearing,
        deltaYaw: m.deltaYaw,
        distance: m.distance,
        fovAlpha: m.fovAlpha,
        decayAlpha: m.decayAlpha,
        isFlashing: m.isFlashing,
        isAnonymousIps: m.isAnonymousIps,
      });
      continue;
    }

    // Circular mean bearing for multi-player cluster centroid
    let sinSum = 0;
    let cosSum = 0;
    let minDist = Infinity;
    let maxDist = 0;
    let maxDecay = 0;
    let anyFlashing = false;

    for (const m of members) {
      const rad = (m.bearing * Math.PI) / 180;
      sinSum += Math.sin(rad);
      cosSum += Math.cos(rad);
      const roundedDist = Math.round(m.distance);
      if (roundedDist < minDist) minDist = roundedDist;
      if (roundedDist > maxDist) maxDist = roundedDist;
      if (m.decayAlpha > maxDecay) maxDecay = m.decayAlpha;
      if (m.isFlashing) anyFlashing = true;
    }

    const centroidBearing = normalizeAngle360((Math.atan2(sinSum, cosSum) * 180) / Math.PI);
    const deltaYaw = shortestSignedAngle(centroidBearing, cameraYaw);
    const fovAlpha = computeFovAlpha(
      Math.abs(deltaYaw),
      effectiveFov,
      settings.fovOcclusionEnabled,
    );

    if (fovAlpha * maxDecay <= 0.02) continue;

    const count = members.length;
    const distRange = minDist === maxDist ? `${minDist}м` : `${minDist}–${maxDist}м`;
    const label = `Группа (${count}) ${distRange}`;

    const groupItem: GroupCompassDisplayItem = {
      kind: 'group',
      id: `group-${members.map((m) => m.bot.id).join('-')}`,
      count,
      members,
      centroidBearing,
      deltaYaw,
      minDistance: minDist,
      maxDistance: maxDist,
      fovAlpha,
      decayAlpha: maxDecay,
      isFlashing: anyFlashing,
      label,
    };

    displayItems.push(groupItem);
  }

  return displayItems;
}
