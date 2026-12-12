export type CardinalLocale = 'ru' | 'en' | 'dual';

export type SoundKind = 'Шаги' | 'Удар' | 'Еда' | 'Копание';

export type FovMode = 'auto' | 'manual';

export type TiltMode = 'dynamic' | 'manual';

export interface PlayerPosition {
  x: number;
  y: number;
  z: number;
}

export interface BotPlayer {
  id: string;
  name: string;
  color: string;
  /** Secondary skin accent for pixel player head */
  hairColor: string;
  /** X coordinate in blocks relative to observer (East = +X, West = -X) */
  x: number;
  /** Z coordinate in blocks relative to observer (South = +Z, North = -Z) */
  z: number;
  lastSoundKind: SoundKind;
}

export interface DetectionRecord {
  botId: string;
  /** Simulation timestamp (ms) when first heard or refreshed by a sound */
  detectedAt: number;
  /** Simulation timestamp (ms) when initial sound flash ends */
  flashUntil: number;
  /** Simulation timestamp (ms) until marker stays at 100% opacity without fading */
  solidUntil: number;
  /** Simulation timestamp (ms) when marker fully fades out (10 min limit) */
  expiresAt: number;
  lastSoundKind: SoundKind;
}

export interface AcousticRipple {
  id: string;
  x: number;
  z: number;
  color: string;
  heard: boolean;
  createdAt: number;
}

export interface CompassSettings {
  locale: CardinalLocale;
  /** Whether FOV follows simulated game client settings or manual slider */
  fovMode: FovMode;
  /** Simulated in-game Options -> FOV value (e.g. 70, 85, 110) */
  gameClientFov: number;
  /** Manual FOV override in degrees (50 - 120) */
  manualFov: number;
  /** Flash duration on new sound in ms (300 - 1000) */
  flashDurationMs: number;
  /** Distance threshold in blocks where marker resets (30 - 80, default 50) */
  resetDistance: number;
  /** Max hearing radius in blocks (16 - 64, default 44) */
  hearingRadius: number;
  /** Retention duration in minutes (1 - 15, default 10) */
  retentionMinutes: number;
  /** Whether tilt reacts dynamically to camera pitch or stays manually fixed */
  tiltMode: TiltMode;
  /** Base / manual 3D tilt angle in degrees (50 - 65) */
  tiltDeg: number;
  /** HUD compass scale (0.75 - 1.35) */
  scale: number;
  /** Vertical offset above hotbar in px (8 - 56) */
  offsetY: number;
  /** Background opacity (0.25 - 0.95) */
  bgOpacity: number;
  /** Separate North-ring arrow opacity (0.0 - 1.0) */
  northArrowOpacity: number;
  /** Hide marker when inside camera FOV */
  fovOcclusionEnabled: boolean;
  /** Play directional Sculk Sensor audio cue on new/post-buffer detection */
  sculkSoundEnabled: boolean;
  /** Sculk cue volume (0.10 - 0.30, default 0.18 = 18%) */
  sculkSoundVolume: number;
}

export interface ComputedMarker {
  bot: BotPlayer;
  record: DetectionRecord;
  bearing: number;
  deltaYaw: number;
  distance: number;
  inFov: boolean;
  /** Smooth 0..1 visibility across the 6-degree FOV edge zone */
  fovAlpha: number;
  isFlashing: boolean;
  visibleOnCompass: boolean;
  /** Opacity multiplier 0..1 from time-based slow decay after solidUntil */
  decayAlpha: number;
  /** True while still inside the 1-1.5 min full-visibility grace window */
  isInSolidWindow: boolean;
  remainingMs: number;
  solidRemainingMs: number;
}
