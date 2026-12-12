/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { InspectorPanel } from './components/InspectorPanel';
import { MinecraftViewport } from './components/MinecraftViewport';
import type {
  AcousticRipple,
  BotPlayer,
  CompassSettings,
  DetectionRecord,
  SoundKind,
} from './types/compass';
import {
  computeBearingAndDistance,
  computeMarkers,
  normalizeAngle360,
  shortestSignedAngle,
} from './utils/compassMath';
import { playSculkSensorSound } from './utils/sculkAudio';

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
];

const DEFAULT_SETTINGS: CompassSettings = {
  locale: 'ru',
  fovMode: 'auto',
  gameClientFov: 85,
  manualFov: 85,
  flashDurationMs: 750,
  resetDistance: 50,
  hearingRadius: 44,
  retentionMinutes: 10,
  tiltDeg: 56,
  scale: 1.3,
  offsetY: 26,
  bgOpacity: 0.8,
  fovOcclusionEnabled: true,
  sculkSoundEnabled: true,
  sculkSoundVolume: 0.18,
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
  const [cameraYaw, setCameraYaw] = useState<number>(15);
  const [activeSlot, setActiveSlot] = useState<number>(1);
  const [bots, setBots] = useState<BotPlayer[]>(INITIAL_BOTS);
  const [settings, setSettings] = useState<CompassSettings>(DEFAULT_SETTINGS);
  const [selectedBotId, setSelectedBotId] = useState<string>(INITIAL_BOTS[0].id);
  const [lastFeedback, setLastFeedback] = useState<string | null>(null);
  const [botsMoving, setBotsMoving] = useState<boolean>(false);
  const [autoFootsteps, setAutoFootsteps] = useState<boolean>(true);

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

  const botMotionRef = useRef<Record<string, BotMotionState>>({
    'bot-1': { headingRad: 0.4, speed: 3.8, nextStepAt: 1200 },
    'bot-2': { headingRad: 2.1, speed: 4.2, nextStepAt: 2400 },
    'bot-3': { headingRad: 3.7, speed: 3.5, nextStepAt: 3600 },
    'bot-4': { headingRad: 5.2, speed: 4.0, nextStepAt: 4500 },
  });

  const [ripples, setRipples] = useState<AcousticRipple[]>([]);

  const handleUpdateSettings = useCallback((patch: Partial<CompassSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleMoveBot = useCallback((botId: string, x: number, z: number) => {
    setBots((prev) => prev.map((b) => (b.id === botId ? { ...b, x, z } : b)));
  }, []);

  const handleTriggerSound = useCallback(
    (botId: string, kind?: SoundKind) => {
      const bot = botsRef.current.find((b) => b.id === botId);
      if (!bot) return;

      const soundKind = kind ?? SOUND_KINDS[Math.floor(Math.random() * SOUND_KINDS.length)];
      const nowSim = simTimeRef.current;
      const { distance, bearing } = computeBearingAndDistance(bot.x, bot.z);
      const deltaYaw = shortestSignedAngle(bearing, cameraYawRef.current);
      const heard = distance <= settings.hearingRadius && distance < settings.resetDistance;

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
          `${bot.name} издал звук (${soundKind}) на ${Math.round(distance)}м — вне радиуса слышимости (${settings.hearingRadius}м).`,
        );
        return;
      }

      const existing = detectionsRef.current[botId];
      // Buffer is considered active while simTime < existing.solidUntil
      const isBufferActive = Boolean(existing && nowSim < existing.solidUntil);

      if (!isBufferActive) {
        // Play directional Sculk-sensor cue and flash ONCE only when buffer wasn't active (or had ended)
        if (settings.sculkSoundEnabled) {
          playSculkSensorSound(deltaYaw, settings.sculkSoundVolume);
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
          `${bot.name}: «${soundKind}» (${Math.round(distance)}м, ${Math.round(bearing)}°) — 1x мигание и звук скалка.`,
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
          `${bot.name}: «${soundKind}» в активном буфере — без повторного мигания и скалк-звука.`,
        );
      }
    },
    [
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

  // Simulation clock + autonomous bot patrol
  useEffect(() => {
    let lastReal = performance.now();
    const interval = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(200, now - lastReal);
      lastReal = now;
      simTimeRef.current += dt;
      const nextSimTime = simTimeRef.current;
      setSimTime(nextSimTime);
      setRipples((prev) => prev.filter((r) => nextSimTime - r.createdAt < 1000));

      if (botsMoving) {
        const dtSec = dt / 1000;
        const stepTriggers: string[] = [];

        setBots((prevBots) =>
          prevBots.map((bot) => {
            const motion = botMotionRef.current[bot.id] ?? {
              headingRad: 0.5,
              speed: 3.8,
              nextStepAt: nextSimTime + 3500,
            };

            // Gentle wandering curve
            motion.headingRad += (Math.sin(nextSimTime * 0.0007 + bot.x * 0.05) * 0.9) * dtSec;

            let nx = bot.x + Math.cos(motion.headingRad) * motion.speed * dtSec;
            let nz = bot.z + Math.sin(motion.headingRad) * motion.speed * dtSec;
            const dist = Math.hypot(nx, nz);

            // Keep bots orbiting within 9..54 blocks so user sees FOV crossing & 50+m border tests
            if (dist < 9) {
              motion.headingRad = Math.atan2(nz, nx);
              nx = Math.cos(motion.headingRad) * 9.2;
              nz = Math.sin(motion.headingRad) * 9.2;
            } else if (dist > 54) {
              motion.headingRad = Math.atan2(-nz, -nx) + (Math.random() - 0.5) * 0.6;
              nx = (nx / dist) * 53.5;
              nz = (nz / dist) * 53.5;
            }

            if (autoFootsteps && nextSimTime >= motion.nextStepAt) {
              motion.nextStepAt = nextSimTime + 3200 + Math.random() * 2000;
              stepTriggers.push(bot.id);
            }

            botMotionRef.current[bot.id] = motion;
            return { ...bot, x: nx, z: nz };
          }),
        );

        if (stepTriggers.length > 0) {
          stepTriggers.forEach((id) => handleTriggerSoundRef.current(id, 'Шаги'));
        }
      }
    }, 50);

    return () => window.clearInterval(interval);
  }, [botsMoving, autoFootsteps]);

  // Purge detections if bot moved beyond resetDistance (50+ blocks) or 10-min timer expired
  useEffect(() => {
    setDetections((prev) => {
      let changed = false;
      const next: Record<string, DetectionRecord> = {};

      for (const [botId, rec] of Object.entries(prev)) {
        const bot = bots.find((b) => b.id === botId);
        if (!bot) {
          changed = true;
          continue;
        }
        const { distance } = computeBearingAndDistance(bot.x, bot.z);
        if (distance >= settings.resetDistance || simTime >= rec.expiresAt) {
          changed = true;
          continue;
        }
        next[botId] = rec;
      }

      return changed ? next : prev;
    });
  }, [bots, simTime, settings.resetDistance]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key >= '1' && e.key <= '9') {
        setActiveSlot(Number(e.key) - 1);
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a' || e.key.toLowerCase() === 'ф') {
        setCameraYaw((prev) => normalizeAngle360(prev - 6));
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd' || e.key.toLowerCase() === 'в') {
        setCameraYaw((prev) => normalizeAngle360(prev + 6));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleTriggerRandomSound = useCallback(() => {
    const audibleBots = bots.filter((b) => {
      const { distance } = computeBearingAndDistance(b.x, b.z);
      return distance <= settings.hearingRadius && distance < settings.resetDistance;
    });
    const pool = audibleBots.length > 0 ? audibleBots : bots;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    if (picked) {
      setSelectedBotId(picked.id);
      handleTriggerSound(picked.id);
    }
  }, [bots, settings.hearingRadius, settings.resetDistance, handleTriggerSound]);

  const handleAdvanceTime = useCallback((ms: number) => {
    simTimeRef.current += ms;
    setSimTime(simTimeRef.current);
  }, []);

  const handleClearDetections = useCallback(() => {
    setDetections({});
    setLastFeedback('Все активные метки сброшены.');
  }, []);

  const computedMarkers = useMemo(
    () => computeMarkers(bots, detections, cameraYaw, simTime, settings),
    [bots, detections, cameraYaw, simTime, settings],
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
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={handleTriggerRandomSound}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F2C38] hover:bg-[#143B4B] border border-[#22D3EE]/35 text-xs font-semibold text-[#67E8F9] transition-colors whitespace-nowrap shrink-0"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Случайный звук</span>
          </button>
        </div>
      </header>

      {/* Main Two-Zone Workbench */}
      <main className="flex-1 flex flex-col lg:flex-row gap-4 p-4 max-w-[1600px] w-full mx-auto">
        <section className="flex-1 min-w-0 flex flex-col">
          <MinecraftViewport
            cameraYaw={cameraYaw}
            onChangeYaw={setCameraYaw}
            bots={bots}
            markers={computedMarkers}
            settings={settings}
            activeSlot={activeSlot}
            onSelectSlot={setActiveSlot}
          />
        </section>

        <InspectorPanel
          cameraYaw={cameraYaw}
          onChangeYaw={setCameraYaw}
          bots={bots}
          markers={computedMarkers}
          ripples={ripples}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          simTime={simTime}
          selectedBotId={selectedBotId}
          onSelectBot={setSelectedBotId}
          onMoveBot={handleMoveBot}
          onTriggerSound={handleTriggerSound}
          onAdvanceTime={handleAdvanceTime}
          onClearDetections={handleClearDetections}
          lastFeedback={lastFeedback}
          botsMoving={botsMoving}
          onToggleBotsMoving={() => setBotsMoving((v) => !v)}
          autoFootsteps={autoFootsteps}
          onToggleAutoFootsteps={() => setAutoFootsteps((v) => !v)}
        />
      </main>
    </div>
  );
}
