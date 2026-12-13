/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Compass, Download, Sliders, Volume2 } from 'lucide-react';
import { InspectorPanel } from './components/InspectorPanel';
import { MinecraftViewport } from './components/MinecraftViewport';
import { ModSettingsModal } from './components/ModSettingsModal';
import { ShaderBuilderModal } from './components/ShaderBuilderModal';
import type {
  AcousticRipple,
  BotPlayer,
  CompassSettings,
  DetectionRecord,
  PlayerPosition,
  SoundKind,
} from './types/compass';
import {
  DEFAULT_HUD_X,
  DEFAULT_HUD_Y,
  SUPER_FOCUS_FADE_OUT_MS,
  SUPER_FOCUS_RANGE_MULT,
  computeBearingAndDistance,
  computeMarkers,
  easeOutCubic,
  normalizeAngle360,
  shortestSignedAngle,
} from './utils/compassMath';
import {
  playSculkSensorSound,
  playSuperFocusSculkEcho,
  preloadSuperFocusAudio,
  setSuperFocusAudioActive,
} from './utils/sculkAudio';
import { getGroundHeightAt } from './utils/terrainHeight';

const INITIAL_BOTS: BotPlayer[] = [
  {
    id: 'bot-1',
    name: 'Alex_PvP',
    color: '#22D3EE',
    hairColor: '#0E7490',
    x: -22,
    z: 18,
    lastSoundKind: 'Шаги',
  },
  {
    id: 'bot-2',
    name: 'Steve_Miner',
    color: '#F59E0B',
    hairColor: '#92400E',
    x: 28,
    z: -10,
    lastSoundKind: 'Копание',
  },
  {
    id: 'bot-3',
    name: 'WardenBait',
    color: '#F43F5E',
    hairColor: '#881337',
    x: 8,
    z: 34,
    lastSoundKind: 'Удар',
  },
  {
    id: 'bot-4',
    name: 'EdgeScout',
    color: '#A78BFA',
    hairColor: '#5B21B6',
    x: -44,
    z: -16,
    lastSoundKind: 'Еда',
  },
  {
    id: 'bot-5',
    name: 'FarScout',
    color: '#38BDF8',
    hairColor: '#0369A1',
    x: 78,
    z: 80,
    lastSoundKind: 'Шаги',
  },
];

const EXTRA_BOT_STYLES: { prefix: string; color: string; hairColor: string }[] = [
  { prefix: 'SculkRunner', color: '#2DD4BF', hairColor: '#115E59' },
  { prefix: 'NetherFox', color: '#FB923C', hairColor: '#9A3412' },
  { prefix: 'EchoScout', color: '#38BDF8', hairColor: '#0369A1' },
  { prefix: 'Amethyst', color: '#C084FC', hairColor: '#6B21A8' },
  { prefix: 'DeepSlime', color: '#4ADE80', hairColor: '#166534' },
  { prefix: 'RedstonePro', color: '#F87171', hairColor: '#991B1B' },
  { prefix: 'GoldRush', color: '#FACC15', hairColor: '#854D0E' },
  { prefix: 'VoidWalk', color: '#818CF8', hairColor: '#3730A3' },
];

const DEFAULT_SETTINGS: CompassSettings = {
  enabled: true,
  locale: 'ru',
  qualityMode: 'standard',
  hudX: DEFAULT_HUD_X,
  hudY: DEFAULT_HUD_Y,
  fovMode: 'auto',
  gameClientFov: 85,
  manualFov: 85,
  flashDurationMs: 750,
  resetDistance: 50,
  hearingRadius: 44,
  retentionMinutes: 10,
  tiltMode: 'dynamic',
  tiltDeg: 56,
  scale: 1.3,
  offsetY: 44,
  bgOpacity: 0.8,
  northArrowOpacity: 0.9,
  fovOcclusionEnabled: true,
  sculkSoundEnabled: true,
  sculkSoundVolume: 0.18,
  superFocusEnabled: true,
  superFocusKey: 'KeyG',
  superFocusHeartbeatEnabled: true,
};

const SOUND_KINDS: SoundKind[] = ['Шаги', 'Удар', 'Еда', 'Копание'];

/** Initial solid visibility window after a sound (1.5 minutes) */
const INITIAL_SOLID_WINDOW_MS = 90_000;
/** Extra solid visibility buffer granted on repeated continuous sounds (+1.25 min) */
const REPEAT_SOUND_BONUS_MS = 75_000;
/** Maximum accumulated solid buffer ahead of current time (3 minutes) */
const MAX_SOLID_BUFFER_MS = 180_000;

interface BotMotionState {
  headingRad: number;
  speed: number;
  nextStepAt: number;
}

export default function App() {
  const [selfPos, setSelfPos] = useState<PlayerPosition>(() => ({
    x: 0,
    y: getGroundHeightAt(0, 0),
    z: 0,
  }));
  const [cameraYaw, setCameraYaw] = useState<number>(15);
  const [cameraPitch, setCameraPitch] = useState<number>(4);
  const [activeSlot, setActiveSlot] = useState<number>(1);
  const [bots, setBots] = useState<BotPlayer[]>(INITIAL_BOTS);
  const [settings, setSettings] = useState<CompassSettings>(DEFAULT_SETTINGS);
  const [selectedBotId, setSelectedBotId] = useState<string>(INITIAL_BOTS[0].id);
  const [lastFeedback, setLastFeedback] = useState<string | null>(null);
  const [botsMoving, setBotsMoving] = useState<boolean>(false);
  const [autoFootsteps, setAutoFootsteps] = useState<boolean>(true);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isHudEditorOpen, setIsHudEditorOpen] = useState<boolean>(false);
  const [returnToSettingsAfterHud, setReturnToSettingsAfterHud] = useState<boolean>(false);
  const [isArenaOpen, setIsArenaOpen] = useState<boolean>(false);
  const [isShaderBuilderOpen, setIsShaderBuilderOpen] = useState<boolean>(false);
  const [isKeySuperFocusHeld, setIsKeySuperFocusHeld] = useState<boolean>(false);
  const [isUiSuperFocusHeld, setIsUiSuperFocusHeld] = useState<boolean>(false);
  const [focusProgress, setFocusProgress] = useState<number>(0);
  const [farFadeElapsedMs, setFarFadeElapsedMs] = useState<number | null>(null);

  const isSuperFocusActive =
    settings.superFocusEnabled && (isKeySuperFocusHeld || isUiSuperFocusHeld);
  const isSuperFocusActiveRef = useRef<boolean>(isSuperFocusActive);
  isSuperFocusActiveRef.current = isSuperFocusActive;
  const superFocusEnabledRef = useRef<boolean>(settings.superFocusEnabled);
  superFocusEnabledRef.current = settings.superFocusEnabled;
  const superFocusKeyRef = useRef<string>(settings.superFocusKey);
  superFocusKeyRef.current = settings.superFocusKey;
  const focusAnimRef = useRef<{
    target: 0 | 1;
    from: number;
    u: number;
  }>({ target: 0, from: 0, u: 1 });
  const focusProgressRef = useRef<number>(0);
  const farFadeStartSimTimeRef = useRef<number | null>(null);
  const prevFocusActiveRef = useRef<boolean>(false);
  const wasAppAudioActiveRef = useRef<boolean>(false);

  const isSettingsOpenRef = useRef<boolean>(false);
  isSettingsOpenRef.current = isSettingsOpen;
  const isHudEditorOpenRef = useRef<boolean>(false);
  isHudEditorOpenRef.current = isHudEditorOpen;
  const returnToSettingsAfterHudRef = useRef<boolean>(false);
  returnToSettingsAfterHudRef.current = returnToSettingsAfterHud;
  const isShaderBuilderOpenRef = useRef<boolean>(false);
  isShaderBuilderOpenRef.current = isShaderBuilderOpen;

  const [simTime, setSimTime] = useState<number>(0);
  const simTimeRef = useRef<number>(0);

  const [detections, setDetections] = useState<Record<string, DetectionRecord>>(() => ({
    'bot-1': {
      botId: 'bot-1',
      detectedAt: 0,
      flashUntil: 750,
      solidUntil: INITIAL_SOLID_WINDOW_MS,
      expiresAt: 10 * 60_000,
      lastSoundKind: 'Шаги',
    },
    'bot-3': {
      botId: 'bot-3',
      detectedAt: 0,
      flashUntil: 0,
      solidUntil: INITIAL_SOLID_WINDOW_MS,
      expiresAt: 10 * 60_000,
      lastSoundKind: 'Удар',
    },
  }));

  const detectionsRef = useRef(detections);
  detectionsRef.current = detections;

  const botsRef = useRef(bots);
  botsRef.current = bots;

  const cameraYawRef = useRef(cameraYaw);
  cameraYawRef.current = cameraYaw;

  const cameraPitchRef = useRef(cameraPitch);
  cameraPitchRef.current = cameraPitch;

  const selfPosRef = useRef(selfPos);
  selfPosRef.current = selfPos;

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const selfVelYRef = useRef<number>(0);
  const pressedKeysRef = useRef<Set<string>>(new Set());

  const botMotionRef = useRef<Record<string, BotMotionState>>({
    'bot-1': { headingRad: 0.4, speed: 3.8, nextStepAt: 1200 },
    'bot-2': { headingRad: 2.1, speed: 4.2, nextStepAt: 2400 },
    'bot-3': { headingRad: 3.7, speed: 3.5, nextStepAt: 3600 },
    'bot-4': { headingRad: 5.2, speed: 4.0, nextStepAt: 4500 },
    'bot-5': { headingRad: 2.7, speed: 3.6, nextStepAt: 2900 },
  });

  const [ripples, setRipples] = useState<AcousticRipple[]>([]);

  const handleUpdateSettings = useCallback((patch: Partial<CompassSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleResetPosition = useCallback(() => {
    const startPos: PlayerPosition = { x: 0, y: getGroundHeightAt(0, 0), z: 0 };
    selfPosRef.current = startPos;
    selfVelYRef.current = 0;
    setSelfPos(startPos);
  }, []);

  const handleMoveBot = useCallback((botId: string, x: number, z: number) => {
    setBots((prev) => prev.map((b) => (b.id === botId ? { ...b, x, z } : b)));
  }, []);

  const nextBotSerialRef = useRef<number>(6);

  const handleAddBot = useCallback(
    (customX?: number, customZ?: number) => {
      const serial = nextBotSerialRef.current++;
      const style = EXTRA_BOT_STYLES[(serial - 6) % EXTRA_BOT_STYLES.length];
      const curSelf = selfPosRef.current;

      let spawnX: number;
      let spawnZ: number;
      if (customX !== undefined && customZ !== undefined) {
        spawnX = Math.max(-156, Math.min(156, customX));
        spawnZ = Math.max(-156, Math.min(156, customZ));
      } else {
        // Spawn behind/to the side of observer within hearing range so it shows immediately on the compass
        const spreadDeg = ((serial * 47) % 180) + 95;
        const bearingRad = (normalizeAngle360(cameraYawRef.current + spreadDeg) * Math.PI) / 180;
        const maxDist = Math.max(14, Math.min(34, settings.hearingRadius - 4));
        const dist = 14 + ((serial * 5.7) % Math.max(4, maxDist - 14));
        spawnX = Math.max(-64, Math.min(64, curSelf.x + Math.sin(bearingRad) * dist));
        spawnZ = Math.max(-64, Math.min(64, curSelf.z - Math.cos(bearingRad) * dist));
      }

      const newId = `bot-${Date.now()}-${serial}`;
      const newBot: BotPlayer = {
        id: newId,
        name: `${style.prefix}_${serial}`,
        color: style.color,
        hairColor: style.hairColor,
        x: spawnX,
        z: spawnZ,
        lastSoundKind: 'Шаги',
      };

      botMotionRef.current[newId] = {
        headingRad: (serial * 1.37) % (Math.PI * 2),
        speed: 3.4 + (serial % 4) * 0.25,
        nextStepAt: simTimeRef.current + 2600 + (serial % 5) * 450,
      };

      const nextBots = [...botsRef.current, newBot];
      botsRef.current = nextBots;
      setBots(nextBots);
      setSelectedBotId(newId);

      const nowSim = simTimeRef.current;
      const { distance, bearing } = computeBearingAndDistance(spawnX, spawnZ, curSelf.x, curSelf.z);
      const deltaYaw = shortestSignedAngle(bearing, cameraYawRef.current);
      const rangeMult = isSuperFocusActiveRef.current ? SUPER_FOCUS_RANGE_MULT : 1;
      const heard =
        distance <= settings.hearingRadius * rangeMult &&
        distance < settings.resetDistance * rangeMult;

      setRipples((prev) => [
        ...prev,
        {
          id: `${newId}-${nowSim}`,
          x: spawnX,
          z: spawnZ,
          color: style.color,
          heard,
          createdAt: nowSim,
        },
      ]);

      if (heard) {
        if (settings.enabled && settings.sculkSoundEnabled) {
          playSculkSensorSound(deltaYaw, settings.sculkSoundVolume);
          if (isSuperFocusActiveRef.current) {
            window.setTimeout(() => playSuperFocusSculkEcho(deltaYaw), 115);
          }
        }
        const nextExpiresAt = nowSim + settings.retentionMinutes * 60_000;
        const nextSolidUntil = Math.min(nextExpiresAt, nowSim + INITIAL_SOLID_WINDOW_MS);
        setDetections((prev) => ({
          ...prev,
          [newId]: {
            botId: newId,
            detectedAt: nowSim,
            flashUntil: nowSim + settings.flashDurationMs,
            solidUntil: nextSolidUntil,
            expiresAt: nextExpiresAt,
            lastSoundKind: 'Шаги',
          },
        }));
      }

      const isDistant = distance >= settings.resetDistance;
      setLastFeedback(
        isDistant
          ? `Добавлена дальняя цель ${newBot.name} (${Math.round(distance)}м) — зажмите фокус, чтобы увидеть метку «ИПС».`
          : `Добавлен игрок ${newBot.name} (${Math.round(distance)}м)${heard ? ' — замечен на компасе.' : ' — вне слуха.'}`,
      );
    },
    [
      settings.enabled,
      settings.flashDurationMs,
      settings.hearingRadius,
      settings.resetDistance,
      settings.retentionMinutes,
      settings.sculkSoundEnabled,
      settings.sculkSoundVolume,
    ],
  );

  const handleAddFarBot = useCallback(() => {
    const curSelf = selfPosRef.current;
    const spreadDeg = ((nextBotSerialRef.current * 53) % 160) + 100;
    const bearingRad = (normalizeAngle360(cameraYawRef.current + spreadDeg) * Math.PI) / 180;
    const minFar = Math.max(settings.resetDistance + 12, 85);
    const maxFar = Math.max(minFar + 10, settings.hearingRadius * SUPER_FOCUS_RANGE_MULT - 8);
    const dist = minFar + ((nextBotSerialRef.current * 11) % Math.max(8, maxFar - minFar));
    const spawnX = Math.max(-145, Math.min(145, curSelf.x + Math.sin(bearingRad) * dist));
    const spawnZ = Math.max(-145, Math.min(145, curSelf.z - Math.cos(bearingRad) * dist));
    handleAddBot(spawnX, spawnZ);
  }, [handleAddBot, settings.hearingRadius, settings.resetDistance]);

  const handleRemoveBot = useCallback((botId: string) => {
    if (botsRef.current.length <= 1) return;
    const removed = botsRef.current.find((b) => b.id === botId);
    const nextBots = botsRef.current.filter((b) => b.id !== botId);
    botsRef.current = nextBots;
    setBots(nextBots);
    delete botMotionRef.current[botId];

    setDetections((prev) => {
      if (!(botId in prev)) return prev;
      const copy = { ...prev };
      delete copy[botId];
      return copy;
    });

    setSelectedBotId((prevSelected) =>
      prevSelected === botId ? nextBots[0]?.id ?? '' : prevSelected,
    );
    if (removed) {
      setLastFeedback(`Игрок ${removed.name} удалён с карты.`);
    }
  }, []);

  const handleTriggerSound = useCallback(
    (botId: string, kind?: SoundKind) => {
      const bot = botsRef.current.find((b) => b.id === botId);
      if (!bot) return;

      const soundKind = kind ?? SOUND_KINDS[Math.floor(Math.random() * SOUND_KINDS.length)];
      const nowSim = simTimeRef.current;
      const curSelf = selfPosRef.current;
      const { distance, bearing } = computeBearingAndDistance(bot.x, bot.z, curSelf.x, curSelf.z);
      const deltaYaw = shortestSignedAngle(bearing, cameraYawRef.current);
      const rangeMult = isSuperFocusActiveRef.current ? SUPER_FOCUS_RANGE_MULT : 1;
      const effectiveHearing = settings.hearingRadius * rangeMult;
      const effectiveReset = settings.resetDistance * rangeMult;
      const heard = distance <= effectiveHearing && distance < effectiveReset;

      setRipples((prev) => [
        ...prev,
        {
          id: `${botId}-${nowSim}-${Math.random()}`,
          x: bot.x,
          z: bot.z,
          color: bot.color,
          heard,
          createdAt: nowSim,
        },
      ]);

      setBots((prev) =>
        prev.map((b) => (b.id === botId ? { ...b, lastSoundKind: soundKind } : b)),
      );

      if (!heard) {
        setLastFeedback(
          `${bot.name} издал звук (${soundKind}) на ${Math.round(distance)}м — вне радиуса слышимости (${effectiveHearing}м).`,
        );
        return;
      }

      const existing = detectionsRef.current[botId];
      // Buffer is considered active while simTime < existing.solidUntil
      const isBufferActive = Boolean(existing && nowSim < existing.solidUntil);
      const isDistant = distance >= settings.resetDistance;
      const displayWho = isDistant ? 'ИПС' : bot.name;

      if (!isBufferActive) {
        // Play directional Sculk-sensor cue and flash ONCE only when buffer wasn't active (or had ended)
        if (settings.enabled && settings.sculkSoundEnabled) {
          playSculkSensorSound(deltaYaw, settings.sculkSoundVolume);
          if (isSuperFocusActiveRef.current) {
            window.setTimeout(() => playSuperFocusSculkEcho(deltaYaw), 115);
          }
        }

        const nextExpiresAt = nowSim + settings.retentionMinutes * 60_000;
        const nextSolidUntil = Math.min(nextExpiresAt, nowSim + INITIAL_SOLID_WINDOW_MS);

        setDetections((prev) => ({
          ...prev,
          [botId]: {
            botId,
            detectedAt: existing ? existing.detectedAt : nowSim,
            flashUntil: nowSim + settings.flashDurationMs,
            solidUntil: nextSolidUntil,
            expiresAt: nextExpiresAt,
            lastSoundKind: soundKind,
          },
        }));

        setLastFeedback(
          `${displayWho}: «${soundKind}» (${Math.round(distance)}м, ${Math.round(bearing)}°) — 1x мигание и звук скалка.`,
        );
      } else {
        // Buffer is still active: extend buffer quietly WITHOUT flashing or replaying Sculk sound
        const nextExpiresAt = nowSim + settings.retentionMinutes * 60_000;
        const extendedSolid = Math.min(
          nextExpiresAt,
          Math.min(nowSim + MAX_SOLID_BUFFER_MS, existing.solidUntil + REPEAT_SOUND_BONUS_MS),
        );

        setDetections((prev) => {
          const current = prev[botId];
          if (!current) return prev;
          return {
            ...prev,
            [botId]: {
              ...current,
              solidUntil: extendedSolid,
              expiresAt: nextExpiresAt,
              lastSoundKind: soundKind,
            },
          };
        });

        setLastFeedback(
          `${displayWho}: «${soundKind}» в активном буфере — без повторного мигания и скалк-звука.`,
        );
      }
    },
    [
      settings.enabled,
      settings.hearingRadius,
      settings.resetDistance,
      settings.flashDurationMs,
      settings.retentionMinutes,
      settings.sculkSoundEnabled,
      settings.sculkSoundVolume,
    ],
  );

  const handleTriggerSoundRef = useRef(handleTriggerSound);
  handleTriggerSoundRef.current = handleTriggerSound;

  // Handle Super-Focus activation/release transitions (far acoustic echo + 2.0s Ease-In fade window)
  useEffect(() => {
    const wasActive = prevFocusActiveRef.current;
    prevFocusActiveRef.current = isSuperFocusActive;

    if (!wasActive && isSuperFocusActive) {
      farFadeStartSimTimeRef.current = null;
      setFarFadeElapsedMs(null);

      // Tune in on distant players (50-150m) that don't yet have an active detection
      const curSelf = selfPosRef.current;
      const curSettings = settingsRef.current;
      const maxFocusHearing = curSettings.hearingRadius * SUPER_FOCUS_RANGE_MULT;
      const maxFocusReset = curSettings.resetDistance * SUPER_FOCUS_RANGE_MULT;

      for (const bot of botsRef.current) {
        if (detectionsRef.current[bot.id]) continue;
        const { distance } = computeBearingAndDistance(bot.x, bot.z, curSelf.x, curSelf.z);
        if (
          distance >= curSettings.resetDistance &&
          distance <= maxFocusHearing &&
          distance < maxFocusReset
        ) {
          handleTriggerSoundRef.current(bot.id, 'Шаги');
        }
      }
    } else if (wasActive && !isSuperFocusActive) {
      farFadeStartSimTimeRef.current = simTimeRef.current;
      setFarFadeElapsedMs(0);
    }
  }, [isSuperFocusActive]);

  // Sync Super-Concentration Web Audio layers (slowed 0.5-pitch sculk, quiet focus tone, optional block heartbeat)
  useEffect(() => {
    const appAudioActive = settings.enabled && isSuperFocusActive && !isSettingsOpen;
    if (appAudioActive) {
      wasAppAudioActiveRef.current = true;
      setSuperFocusAudioActive(true, {
        sculkEnabled: settings.sculkSoundEnabled,
        heartbeatEnabled: settings.superFocusHeartbeatEnabled,
      });
    } else if (wasAppAudioActiveRef.current) {
      wasAppAudioActiveRef.current = false;
      setSuperFocusAudioActive(false, {
        sculkEnabled: settings.sculkSoundEnabled,
        heartbeatEnabled: settings.superFocusHeartbeatEnabled,
      });
    }
  }, [
    settings.enabled,
    isSuperFocusActive,
    isSettingsOpen,
    settings.sculkSoundEnabled,
    settings.superFocusHeartbeatEnabled,
  ]);

  useEffect(() => {
    preloadSuperFocusAudio();
    return () => {
      if (wasAppAudioActiveRef.current) {
        wasAppAudioActiveRef.current = false;
        setSuperFocusAudioActive(false, {
          sculkEnabled: false,
          heartbeatEnabled: false,
        });
      }
    };
  }, []);

  // Unified 60fps simulation loop: Minecraft walking/jumping/look + Super-Focus easing + bot patrol & acoustic clock
  useEffect(() => {
    let lastReal = performance.now();
    let simSyncAccum = 0;
    let lastSyncedFocusP = focusProgressRef.current;
    let rafId = 0;
    let disposed = false;

    const step = (now: number) => {
      if (disposed) return;

      const dtMs = Math.min(50, Math.max(1, now - lastReal));
      const dtSec = dtMs / 1000;
      lastReal = now;

      simTimeRef.current += dtMs;
      simSyncAccum += dtMs;

      // 0) Directional ease-out curves: ease-out on hold/press (0->1) and ease-out on release (1->0)
      const targetFocus: 0 | 1 = isSuperFocusActiveRef.current ? 1 : 0;
      const anim = focusAnimRef.current;
      if (anim.target !== targetFocus) {
        anim.target = targetFocus;
        anim.from = focusProgressRef.current;
        anim.u = 0;
      }

      if (anim.u < 1) {
        const durationSec = anim.target === 1 ? 0.28 : 0.34;
        anim.u = Math.min(1, anim.u + dtSec / durationSec);
        const nextFocus =
          anim.target === 1
            ? anim.from + (1 - anim.from) * easeOutCubic(anim.u)
            : anim.from * (1 - easeOutCubic(anim.u));
        focusProgressRef.current = nextFocus;
        if (Math.abs(nextFocus - lastSyncedFocusP) > 0.001 || anim.u === 1) {
          lastSyncedFocusP = nextFocus;
          setFocusProgress(nextFocus);
        }
      }

      if (farFadeStartSimTimeRef.current !== null) {
        const elapsed = Math.max(0, simTimeRef.current - farFadeStartSimTimeRef.current);
        if (elapsed >= SUPER_FOCUS_FADE_OUT_MS + 35) {
          farFadeStartSimTimeRef.current = null;
          setFarFadeElapsedMs(null);
        } else {
          setFarFadeElapsedMs(elapsed);
        }
      }

      // 1) Keyboard look (Arrow keys)
      const keys = pressedKeysRef.current;
      let yawDelta = 0;
      let pitchDelta = 0;
      if (keys.has('ArrowLeft')) yawDelta -= 125 * dtSec;
      if (keys.has('ArrowRight')) yawDelta += 125 * dtSec;
      if (keys.has('ArrowUp')) pitchDelta -= 95 * dtSec;
      if (keys.has('ArrowDown')) pitchDelta += 95 * dtSec;

      if (yawDelta !== 0) {
        const nextYaw = normalizeAngle360(cameraYawRef.current + yawDelta);
        cameraYawRef.current = nextYaw;
        setCameraYaw(nextYaw);
      }
      if (pitchDelta !== 0) {
        const nextPitch = Math.max(-85, Math.min(85, cameraPitchRef.current + pitchDelta));
        cameraPitchRef.current = nextPitch;
        setCameraPitch(nextPitch);
      }

      // 2) Minecraft-style WASD + Shift sprint + Space jump movement
      const forwardInput = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
      const strafeInput = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
      const sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');

      const cur = selfPosRef.current;
      let nx = cur.x;
      let nz = cur.z;
      let ny = cur.y;
      let vy = selfVelYRef.current;

      if (forwardInput !== 0 || strafeInput !== 0) {
        const len = Math.hypot(forwardInput, strafeInput);
        const fNorm = forwardInput / len;
        const sNorm = strafeInput / len;

        const yawRad = (cameraYawRef.current * Math.PI) / 180;
        const fwdX = Math.sin(yawRad);
        const fwdZ = -Math.cos(yawRad);
        const rightX = Math.cos(yawRad);
        const rightZ = Math.sin(yawRad);

        const speed = sprinting ? 7.6 : 4.6;
        const candX = Math.max(-51, Math.min(51, cur.x + (fwdX * fNorm + rightX * sNorm) * speed * dtSec));
        const candZ = Math.max(-51, Math.min(51, cur.z + (fwdZ * fNorm + rightZ * sNorm) * speed * dtSec));

        // Step up 1-block terrain ledges smoothly; block against taller walls unless jumped
        const stepCeiling = cur.y + 1.05;
        if (getGroundHeightAt(candX, cur.z) <= stepCeiling) {
          nx = candX;
        }
        if (getGroundHeightAt(nx, candZ) <= stepCeiling) {
          nz = candZ;
        }
      }

      const groundAtNext = getGroundHeightAt(nx, nz);
      const onGround = cur.y <= getGroundHeightAt(cur.x, cur.z) + 0.05 && vy <= 0.01;
      if (keys.has('Space') && onGround) {
        vy = 8.4;
      }

      vy -= 24 * dtSec;
      ny = cur.y + vy * dtSec;
      if (ny <= groundAtNext) {
        ny = groundAtNext;
        vy = 0;
      }
      selfVelYRef.current = vy;

      if (
        Math.abs(nx - cur.x) > 1e-4 ||
        Math.abs(ny - cur.y) > 1e-4 ||
        Math.abs(nz - cur.z) > 1e-4
      ) {
        const nextPos = { x: nx, y: ny, z: nz };
        selfPosRef.current = nextPos;
        setSelfPos(nextPos);
      }

      // 3) ~50ms cadence sync for simulation clock, ripples & bot patrol
      if (simSyncAccum >= 50) {
        const botDtSec = simSyncAccum / 1000;
        simSyncAccum = 0;
        const nextSimTime = simTimeRef.current;
        setSimTime(nextSimTime);
        setRipples((prev) =>
          prev.length > 0 ? prev.filter((r) => nextSimTime - r.createdAt < 1000) : prev,
        );

        if (botsMoving) {
          const stepTriggers: string[] = [];

          setBots((prevBots) =>
            prevBots.map((bot) => {
              const motion = botMotionRef.current[bot.id] ?? {
                headingRad: 0.5,
                speed: 3.8,
                nextStepAt: nextSimTime + 3500,
              };

              motion.headingRad += Math.sin(nextSimTime * 0.0007 + bot.x * 0.05) * 0.9 * botDtSec;

              let bx = bot.x + Math.cos(motion.headingRad) * motion.speed * botDtSec;
              let bz = bot.z + Math.sin(motion.headingRad) * motion.speed * botDtSec;
              const dist = Math.hypot(bx, bz);

              const maxPatrolDist = Math.hypot(bot.x, bot.z) > 65 ? 142 : 54;
              if (dist < 9) {
                motion.headingRad = Math.atan2(bz, bx);
                bx = Math.cos(motion.headingRad) * 9.2;
                bz = Math.sin(motion.headingRad) * 9.2;
              } else if (dist > maxPatrolDist) {
                motion.headingRad = Math.atan2(-bz, -bx) + (Math.random() - 0.5) * 0.6;
                bx = (bx / dist) * (maxPatrolDist - 0.5);
                bz = (bz / dist) * (maxPatrolDist - 0.5);
              }

              if (autoFootsteps && nextSimTime >= motion.nextStepAt) {
                motion.nextStepAt = nextSimTime + 3200 + Math.random() * 2000;
                stepTriggers.push(bot.id);
              }

              botMotionRef.current[bot.id] = motion;
              return { ...bot, x: bx, z: bz };
            }),
          );

          if (stepTriggers.length > 0) {
            stepTriggers.forEach((id) => handleTriggerSoundRef.current(id, 'Шаги'));
          }
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
    };
  }, [botsMoving, autoFootsteps]);

  // Purge detections if bot moved beyond active resetDistance (50m normal, 150m during Super-Focus + 2s Ease-In fade)
  useEffect(() => {
    const keepFarDetections =
      isSuperFocusActive || (farFadeElapsedMs !== null && farFadeElapsedMs < SUPER_FOCUS_FADE_OUT_MS);
    const activeResetBoundary = keepFarDetections
      ? settings.resetDistance * SUPER_FOCUS_RANGE_MULT
      : settings.resetDistance;

    setDetections((prev) => {
      let changed = false;
      const next: Record<string, DetectionRecord> = {};

      for (const [botId, rec] of Object.entries(prev)) {
        const bot = bots.find((b) => b.id === botId);
        if (!bot) {
          changed = true;
          continue;
        }
        const { distance } = computeBearingAndDistance(bot.x, bot.z, selfPos.x, selfPos.z);
        if (distance >= activeResetBoundary || simTime >= rec.expiresAt) {
          changed = true;
          continue;
        }
        next[botId] = rec;
      }

      return changed ? next : prev;
    });
  }, [bots, simTime, settings.resetDistance, selfPos.x, selfPos.z, isSuperFocusActive, farFadeElapsedMs]);

  useEffect(() => {
    if (isSettingsOpen || isShaderBuilderOpen || isHudEditorOpen) {
      pressedKeysRef.current.clear();
      setIsKeySuperFocusHeld(false);
      setIsUiSuperFocusHeld(false);
    }
  }, [isSettingsOpen, isShaderBuilderOpen, isHudEditorOpen]);

  useEffect(() => {
    const isFormTarget = (target: EventTarget | null) =>
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isFormTarget(e.target)) {
        if (e.code === 'Escape' && isShaderBuilderOpenRef.current) {
          setIsShaderBuilderOpen(false);
        }
        return;
      }

      if (e.code === 'KeyK') {
        e.preventDefault();
        if (isHudEditorOpenRef.current) {
          setIsHudEditorOpen(false);
        }
        setIsSettingsOpen((v) => !v);
        return;
      }

      if (e.code === 'Escape' && isHudEditorOpenRef.current) {
        e.preventDefault();
        setIsHudEditorOpen(false);
        if (returnToSettingsAfterHudRef.current) {
          setReturnToSettingsAfterHud(false);
          setIsSettingsOpen(true);
        }
        return;
      }

      if (e.code === 'Escape' && isShaderBuilderOpenRef.current) {
        e.preventDefault();
        setIsShaderBuilderOpen(false);
        return;
      }

      if (e.code === 'Escape' && isSettingsOpenRef.current) {
        e.preventDefault();
        setIsSettingsOpen(false);
        return;
      }

      if (isSettingsOpenRef.current || isShaderBuilderOpenRef.current || isHudEditorOpenRef.current) return;

      if (superFocusEnabledRef.current && e.code === superFocusKeyRef.current) {
        e.preventDefault();
        if (!e.repeat) {
          setIsKeySuperFocusHeld(true);
        }
        return;
      }

      if (e.key >= '1' && e.key <= '9') {
        setActiveSlot(Number(e.key) - 1);
        return;
      }

      if (
        e.code === 'Space' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        e.preventDefault();
      }
      pressedKeysRef.current.add(e.code);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      pressedKeysRef.current.delete(e.code);
      if (e.code === superFocusKeyRef.current) {
        setIsKeySuperFocusHeld(false);
      }
    };

    const handleBlur = () => {
      pressedKeysRef.current.clear();
      setIsKeySuperFocusHeld(false);
      setIsUiSuperFocusHeld(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  const handleTriggerRandomSound = useCallback(() => {
    const rangeMult = isSuperFocusActiveRef.current ? SUPER_FOCUS_RANGE_MULT : 1;
    const audibleBots = bots.filter((b) => {
      const { distance } = computeBearingAndDistance(b.x, b.z, selfPos.x, selfPos.z);
      return (
        distance <= settings.hearingRadius * rangeMult &&
        distance < settings.resetDistance * rangeMult
      );
    });
    const pool = audibleBots.length > 0 ? audibleBots : bots;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    if (picked) {
      setSelectedBotId(picked.id);
      handleTriggerSound(picked.id);
    }
  }, [bots, selfPos.x, selfPos.z, settings.hearingRadius, settings.resetDistance, handleTriggerSound]);

  const handleAdvanceTime = useCallback((ms: number) => {
    simTimeRef.current += ms;
    setSimTime(simTimeRef.current);
  }, []);

  const handleClearDetections = useCallback(() => {
    setDetections({});
    setLastFeedback('Все активные метки сброшены.');
  }, []);

  const handleClusterBots = useCallback(() => {
    const curSelf = selfPosRef.current;
    // Place all bots inside a tight 3.6° sector behind/right of observer so FOV doesn't hide them
    const targetSectorBearing = normalizeAngle360(cameraYawRef.current + 135);
    const distances = [14, 19, 24, 29, 34, 38, 41, 45];
    const total = botsRef.current.length;

    const updatedBots = botsRef.current.map((b, idx) => {
      const offsetDeg = total > 1 ? -1.8 + (3.6 * idx) / (total - 1) : 0;
      const bearing = targetSectorBearing + offsetDeg;
      const rad = (bearing * Math.PI) / 180;
      const d = Math.min(settings.hearingRadius - 2, distances[idx % distances.length]);
      return {
        ...b,
        x: curSelf.x + Math.sin(rad) * d,
        z: curSelf.z - Math.cos(rad) * d,
      };
    });

    botsRef.current = updatedBots;
    setBots(updatedBots);

    const nowSim = simTimeRef.current;
    const nextExpiresAt = nowSim + settings.retentionMinutes * 60_000;
    const nextSolidUntil = Math.min(nextExpiresAt, nowSim + INITIAL_SOLID_WINDOW_MS);
    const nextDetections: Record<string, DetectionRecord> = {};
    updatedBots.forEach((b) => {
      nextDetections[b.id] = {
        botId: b.id,
        detectedAt: nowSim,
        flashUntil: nowSim + settings.flashDurationMs,
        solidUntil: nextSolidUntil,
        expiresAt: nextExpiresAt,
        lastSoundKind: 'Шаги',
      };
    });
    setDetections(nextDetections);
    setLastFeedback('Все игроки собраны в сектор 5° — отображается метка «Группа».');
  }, [settings.hearingRadius, settings.retentionMinutes, settings.flashDurationMs]);

  const handleOpenHudEditorFromSettings = useCallback(() => {
    setReturnToSettingsAfterHud(true);
    setIsSettingsOpen(false);
    setIsHudEditorOpen(true);
  }, []);

  const handleOpenHudEditorFromArena = useCallback(() => {
    setReturnToSettingsAfterHud(false);
    setIsHudEditorOpen(true);
  }, []);

  const handleCloseHudEditor = useCallback(() => {
    setIsHudEditorOpen(false);
    if (returnToSettingsAfterHud) {
      setReturnToSettingsAfterHud(false);
      setIsSettingsOpen(true);
    }
  }, [returnToSettingsAfterHud]);

  const computedMarkers = useMemo(
    () =>
      computeMarkers(bots, detections, cameraYaw, simTime, settings, selfPos.x, selfPos.z, {
        focusProgress,
        isHeld: isSuperFocusActive,
        farFadeElapsedMs,
      }),
    [
      bots,
      detections,
      cameraYaw,
      simTime,
      settings,
      selfPos.x,
      selfPos.z,
      focusProgress,
      isSuperFocusActive,
      farFadeElapsedMs,
    ],
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#05090E] text-[#D8E2E8]">
      {/* Clean 3-Zone Top Bar */}
      <header className="flex items-center justify-between gap-8 px-6 py-3.5 border-b border-[#22D3EE]/15 bg-[#060C12]">
        <span className="text-base sm:text-lg font-bold tracking-tight text-[#E6F1F5] whitespace-nowrap shrink-0">
          Sculk Compass HUD
        </span>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#82A0AC]">
          <button
            type="button"
            onClick={() => handleUpdateSettings({ locale: 'ru' })}
            className={`transition-colors whitespace-nowrap shrink-0 ${
              settings.locale === 'ru'
                ? 'text-[#22D3EE] underline underline-offset-4'
                : 'hover:text-[#E6F1F5]'
            }`}
          >
            С / В / Ю / З
          </button>
          <button
            type="button"
            onClick={() => handleUpdateSettings({ locale: 'en' })}
            className={`transition-colors whitespace-nowrap shrink-0 ${
              settings.locale === 'en'
                ? 'text-[#22D3EE] underline underline-offset-4'
                : 'hover:text-[#E6F1F5]'
            }`}
          >
            N / E / S / W
          </button>
          <button
            type="button"
            onClick={() => handleUpdateSettings({ locale: 'dual' })}
            className={`transition-colors whitespace-nowrap shrink-0 ${
              settings.locale === 'dual'
                ? 'text-[#22D3EE] underline underline-offset-4'
                : 'hover:text-[#E6F1F5]'
            }`}
          >
            Оба (С·N)
          </button>
          <button
            type="button"
            onClick={() =>
              handleUpdateSettings({
                fovMode: settings.fovMode === 'auto' ? 'manual' : 'auto',
              })
            }
            className="hover:text-[#E6F1F5] transition-colors whitespace-nowrap shrink-0"
          >
            FOV: {settings.fovMode === 'auto' ? 'Авто' : 'Ручной'}
          </button>
          <button
            type="button"
            onClick={() =>
              handleUpdateSettings({
                tiltMode: settings.tiltMode === 'dynamic' ? 'manual' : 'dynamic',
              })
            }
            className={`transition-colors whitespace-nowrap shrink-0 ${
              settings.tiltMode === 'dynamic'
                ? 'text-[#22D3EE] underline underline-offset-4'
                : 'hover:text-[#E6F1F5]'
            }`}
          >
            Наклон: {settings.tiltMode === 'dynamic' ? 'Динам.' : 'Ручной'}
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsShaderBuilderOpen(true)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              isShaderBuilderOpen
                ? 'bg-[#123242] border-[#22D3EE]/55 text-[#67E8F9]'
                : 'bg-[#08131C] hover:bg-[#0D1E2C] border-[#22D3EE]/30 text-[#67E8F9]'
            }`}
            title="Настроить HEX-цвет, туман и скачать Sculk-Echo .zip для Iris"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Шейдер .zip</span>
          </button>

          <button
            type="button"
            onClick={() => setIsArenaOpen((v) => !v)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              isArenaOpen
                ? 'bg-[#123242] border-[#22D3EE]/55 text-[#67E8F9]'
                : 'bg-[#08131C] hover:bg-[#0D1E2C] border-[#1A3344] text-[#9AB5C1] hover:text-[#E6F1F5]'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Арена</span>
          </button>

          <button
            type="button"
            onClick={handleTriggerRandomSound}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0F2C38] hover:bg-[#143B4B] border border-[#22D3EE]/35 text-xs font-semibold text-[#67E8F9] transition-colors whitespace-nowrap shrink-0"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Случайный звук</span>
          </button>

          <button
            type="button"
            onClick={() => setIsSettingsOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#102E3D] hover:bg-[#163F53] border border-[#22D3EE]/45 text-xs font-semibold text-[#E6F1F5] transition-colors whitespace-nowrap shrink-0"
          >
            <Sliders className="w-3.5 h-3.5 text-[#22D3EE]" />
            <span>Настройки (K)</span>
          </button>
        </div>
      </header>

      {/* Full-Viewport 3D Minecraft World Preview */}
      <main className="relative flex-1 flex flex-col p-4 max-w-[1600px] w-full mx-auto">
        <section className="flex-1 min-h-0 flex flex-col">
          <MinecraftViewport
            selfPos={selfPos}
            cameraYaw={cameraYaw}
            cameraPitch={cameraPitch}
            onChangeYaw={setCameraYaw}
            onChangePitch={setCameraPitch}
            bots={bots}
            markers={computedMarkers}
            ripples={ripples}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            activeSlot={activeSlot}
            onSelectSlot={setActiveSlot}
            botsMoving={botsMoving}
            focusProgress={focusProgress}
            isSuperFocusActive={isSuperFocusActive}
            onHoldSuperFocus={setIsUiSuperFocusHeld}
            disablePointerLock={
              isSettingsOpen || isArenaOpen || isShaderBuilderOpen || isHudEditorOpen
            }
            isHudEditorOpen={isHudEditorOpen}
            onCloseHudEditor={handleCloseHudEditor}
          />
        </section>

        {/* Optional Floating Arena & Players Drawer */}
        {isArenaOpen && (
          <div className="fixed top-[68px] right-4 bottom-4 z-40 w-[calc(100vw-2rem)] sm:w-[400px]">
            <InspectorPanel
              selfPos={selfPos}
              onResetPosition={handleResetPosition}
              cameraYaw={cameraYaw}
              cameraPitch={cameraPitch}
              onChangeYaw={setCameraYaw}
              onChangePitch={setCameraPitch}
              bots={bots}
              markers={computedMarkers}
              ripples={ripples}
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              simTime={simTime}
              selectedBotId={selectedBotId}
              onSelectBot={setSelectedBotId}
              onMoveBot={handleMoveBot}
              onAddBot={handleAddBot}
              onAddFarBot={handleAddFarBot}
              onRemoveBot={handleRemoveBot}
              onTriggerSound={handleTriggerSound}
              onClusterBots={handleClusterBots}
              onOpenHudEditor={handleOpenHudEditorFromArena}
              onAdvanceTime={handleAdvanceTime}
              onClearDetections={handleClearDetections}
              lastFeedback={lastFeedback}
              botsMoving={botsMoving}
              onToggleBotsMoving={() => setBotsMoving((v) => !v)}
              autoFootsteps={autoFootsteps}
              onToggleAutoFootsteps={() => setAutoFootsteps((v) => !v)}
              focusProgress={focusProgress}
              isSuperFocusActive={isSuperFocusActive}
              onHoldSuperFocus={setIsUiSuperFocusHeld}
              onClose={() => setIsArenaOpen(false)}
            />
          </div>
        )}
      </main>

      {/* Mod Settings Modal Window (K key): Left = Settings, Right = Live Compass Preview */}
      <ModSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onOpenHudEditor={handleOpenHudEditorFromSettings}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        onResetDefaults={() => setSettings(DEFAULT_SETTINGS)}
        cameraYaw={cameraYaw}
        cameraPitch={cameraPitch}
        onChangeYaw={setCameraYaw}
        onChangePitch={setCameraPitch}
        liveMarkers={computedMarkers}
      />

      {/* Shaderpack Customizer & HEX Exporter Modal */}
      <ShaderBuilderModal
        isOpen={isShaderBuilderOpen}
        onClose={() => setIsShaderBuilderOpen(false)}
      />
    </div>
  );
}
