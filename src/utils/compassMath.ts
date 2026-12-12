import type { BotPlayer, CardinalLocale, ComputedMarker, CompassSettings, DetectionRecord } from '../types/compass';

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

export function getEffectiveFov(settings: CompassSettings): number {
  return settings.fovMode === 'auto' ? settings.gameClientFov : settings.manualFov;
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
    // Smooth transition between 0 deg (base) and -10 deg (maxTilt = 65 deg)
    const t = -cameraPitchDeg / 10;
    return base + t * (maxTilt - base);
  }
  // Looking down: 0 deg (base) -> +75 deg (30 deg)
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
): ComputedMarker[] {
  const result: ComputedMarker[] = [];
  const effectiveFov = getEffectiveFov(settings);
  const halfFov = effectiveFov / 2;
  const fadeOuter = halfFov + FOV_EDGE_FEATHER_DEG / 2;
  const fadeInner = halfFov - FOV_EDGE_FEATHER_DEG / 2;

  for (const bot of bots) {
    const record = detections[bot.id];
    if (!record) continue;

    const { bearing, distance } = computeBearingAndDistance(bot.x, bot.z, selfX, selfZ);
    const remainingMs = record.expiresAt - simTime;
    if (remainingMs <= 0 || distance >= settings.resetDistance) {
      continue;
    }

    // Two-stage opacity decay:
    // 1) While simTime < solidUntil (initial 1.5 min + +1.25 min per repeated sound), alpha = 1
    // 2) After solidUntil, slowly fades from 1 -> 0 until expiresAt
    const solidRemainingMs = Math.max(0, record.solidUntil - simTime);
    const isInSolidWindow = solidRemainingMs > 0;
    let decayAlpha = 1;

    if (!isInSolidWindow) {
      const fadeSpan = Math.max(1, record.expiresAt - record.solidUntil);
      const fadeElapsed = simTime - record.solidUntil;
      decayAlpha = Math.max(0, Math.min(1, 1 - fadeElapsed / fadeSpan));
    }

    if (decayAlpha <= 0.01) {
      continue;
    }

    const deltaYaw = shortestSignedAngle(bearing, cameraYaw);
    const absDelta = Math.abs(deltaYaw);

    let fovAlpha = 1;
    if (settings.fovOcclusionEnabled) {
      if (absDelta <= fadeInner) {
        fovAlpha = 0;
      } else if (absDelta >= fadeOuter) {
        fovAlpha = 1;
      } else {
        fovAlpha = (absDelta - fadeInner) / FOV_EDGE_FEATHER_DEG;
      }
    }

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
    });
  }

  return result;
}
