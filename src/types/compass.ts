export type CardinalLocale = 'ru' | 'en' | 'dual';

export type SoundKind = 'Шаги' | 'Удар' | 'Еда' | 'Копание';

export type FovMode = 'auto' | 'manual';

export type TiltMode = 'dynamic' | 'manual';

export type CompassQualityMode = 'pixel' | 'standard' | 'ultra';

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
  /** Whether the Sculk Compass HUD overlay is enabled */
  enabled: boolean;
  locale: CardinalLocale;
  /** Render fidelity preset: retro pixelated, standard mod look, or smooth anti-aliased glow */
  qualityMode: CompassQualityMode;
  /** Normalized horizontal HUD screen position (0.06..0.94, default 0.50 = center) */
  hudX: number;
  /** Normalized vertical HUD screen position (0.10..0.90, default 0.74 = above hotbar) */
  hudY: number;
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
  /** HUD compass scale (0.75 - 1.60) */
  scale: number;
  /** Legacy vertical offset above hotbar in px (kept for backwards compatibility) */
  offsetY: number;
  /** Background opacity (0.25 - 0.95) */
  bgOpacity: number;
  /** Separate North-ring arrow opacity (0.0 - 1.0) */
  northArrowOpacity: number;
  /** Hide marker when inside camera FOV */
  fovOcclusionEnabled: boolean;
  /** Play directional Sculk Sensor audio cue on new/post-buffer detection */
  sculkSoundEnabled: boolean;
  /** Sculk cue volume (0.05 - 0.40, default 0.18 = 18%) */
  sculkSoundVolume: number;
  /** Enable hold-to-focus Super-Concentration mode (-25% FOV, 3x hearing/reset range, anonymous IPS) */
  superFocusEnabled: boolean;
  /** KeyboardEvent.code for hold-to-focus Super-Concentration (default 'KeyG') */
  superFocusKey: string;
  /** Optional block-sound heartbeat (~25% volume) while Super-Concentration is held */
  superFocusHeartbeatEnabled: boolean;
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
  /** Opacity multiplier 0..1 from time-based slow decay after solidUntil (combined with farFadeAlpha) */
  decayAlpha: number;
  /** True while still inside the 1-1.5 min full-visibility grace window */
  isInSolidWindow: boolean;
  remainingMs: number;
  solidRemainingMs: number;
  /** True when target is beyond base resetDistance (>= 50m) and rendered as anonymous ИПС silhouette */
  isAnonymousIps?: boolean;
  /** Ease-In fade-out multiplier (0..1) for distant targets after releasing Super-Focus */
  farFadeAlpha?: number;
}

export interface SingleCompassDisplayItem {
  kind: 'single';
  id: string;
  marker: ComputedMarker;
  bearing: number;
  deltaYaw: number;
  distance: number;
  fovAlpha: number;
  decayAlpha: number;
  isFlashing: boolean;
  isAnonymousIps?: boolean;
}

export interface GroupCompassDisplayItem {
  kind: 'group';
  id: string;
  count: number;
  members: ComputedMarker[];
  centroidBearing: number;
  deltaYaw: number;
  minDistance: number;
  maxDistance: number;
  fovAlpha: number;
  decayAlpha: number;
  isFlashing: boolean;
  label: string;
}

export type CompassDisplayItem = SingleCompassDisplayItem | GroupCompassDisplayItem;
