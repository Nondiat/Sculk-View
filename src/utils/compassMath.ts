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
 * and planar distance in blocks.
 */
export function computeBearingAndDistance(x: number, z: number): { bearing: number; distance: number } {
  const distance = Math.hypot(x, z);
  const rad = Math.atan2(x, -z);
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
): ComputedMarker[] {
  const result: ComputedMarker[] = [];
  const effectiveFov = getEffectiveFov(settings);
  const halfFov = effectiveFov / 2;
  const fadeOuter = halfFov + FOV_EDGE_FEATHER_DEG / 2;
  const fadeInner = halfFov - FOV_EDGE_FEATHER_DEG / 2;

  for (const bot of bots) {
    const record = detections[bot.id];
    if (!record) continue;

    const { bearing, distance } = computeBearingAndDistance(bot.x, bot.z);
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
