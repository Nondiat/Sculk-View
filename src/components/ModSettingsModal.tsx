import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sliders, X, RotateCcw, Sparkles, Move, Crosshair, Eye } from 'lucide-react';
import type {
  CardinalLocale,
  CompassQualityMode,
  CompassSettings,
  ComputedMarker,
  FovMode,
  TiltMode,
} from '../types/compass';
import {
  DEFAULT_HUD_X,
  DEFAULT_HUD_Y,
  SUPER_FOCUS_FADE_OUT_MS,
  computeEaseInFadeMultiplier,
  computeEffectiveTiltDeg,
  computeFocusEffectiveFov,
  easeOutCubic,
  formatKeyCodeLabel,
  normalizeAngle360,
  shortestSignedAngle,
} from '../utils/compassMath';
import { setSuperFocusAudioActive } from '../utils/sculkAudio';
import { SculkCompass3D } from './SculkCompass3D';

interface ModSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenHudEditor: () => void;
  settings: CompassSettings;
  onUpdateSettings: (patch: Partial<CompassSettings>) => void;
  onResetDefaults: () => void;
  cameraYaw: number;
  cameraPitch: number;
  onChangeYaw: (yaw: number) => void;
  onChangePitch: (pitch: number) => void;
  liveMarkers: ComputedMarker[];
}

const CLIENT_FOV_PRESETS = [
  { label: '70°', value: 70 },
  { label: '85°', value: 85 },
  { label: '95°', value: 95 },
  { label: '110°', value: 110 },
];

const PREVIEW_MARKER_MODES: { id: string; label: string; clusterCount: number }[] = [
  { id: 'single3', label: 'Метки: 3 цели', clusterCount: 0 },
  { id: 'group2', label: 'Гр. (2)', clusterCount: 2 },
  { id: 'group4', label: 'Гр. (4)', clusterCount: 4 },
  { id: 'group6', label: 'Гр. (6)', clusterCount: 6 },
  { id: 'group7', label: 'Гр. (7+)', clusterCount: 7 },
  { id: 'off', label: 'Метки: Выкл', clusterCount: -1 },
];

const QUALITY_OPTIONS: { id: CompassQualityMode; label: string }[] = [
  { id: 'pixel', label: 'Пиксели' },
  { id: 'standard', label: 'Обычный' },
  { id: 'ultra', label: 'Ультра' },
];

interface ApproachAnim {
  botIndex: number;
  startBearing: number;
  endBearing: number;
  startTime: number;
  durationMs: number;
}

export const ModSettingsModal: React.FC<ModSettingsModalProps> = ({
  isOpen,
  onClose,
  onOpenHudEditor,
  settings,
  onUpdateSettings,
  onResetDefaults,
  cameraYaw,
  cameraPitch,
  onChangeYaw,
  onChangePitch,
  liveMarkers,
}) => {
  const [previewModeIdx, setPreviewModeIdx] = useState(0);
  const [customGroupCount, setCustomGroupCount] = useState<number | null>(null);
  const [activeApproach, setActiveApproach] = useState<ApproachAnim | null>(null);
  const [approachNow, setApproachNow] = useState(0);
  const [demoFlashUntil, setDemoFlashUntil] = useState(0);
  const [nowTick, setNowTick] = useState(0);
  const [isCapturingFocusKey, setIsCapturingFocusKey] = useState(false);
  const [previewFocusHeld, setPreviewFocusHeld] = useState(false);
  const [previewFocusProgress, setPreviewFocusProgress] = useState(0);
  const [previewFarFadeElapsed, setPreviewFarFadeElapsed] = useState<number | null>(null);
  const previewFocusAnimRef = useRef<{
    target: 0 | 1;
    from: number;
    u: number;
  }>({ target: 0, from: 0, u: 1 });
  const previewFocusProgressRef = useRef(0);
  const previewFarFadeStartRef = useRef<number | null>(null);
  const prevPreviewFocusHeldRef = useRef(false);
  const wasModalAudioActiveRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      setIsCapturingFocusKey(false);
      setPreviewFocusHeld(false);
      setPreviewFocusProgress(0);
      setPreviewFarFadeElapsed(null);
      previewFocusAnimRef.current = { target: 0, from: 0, u: 1 };
      previewFocusProgressRef.current = 0;
      previewFarFadeStartRef.current = null;
      prevPreviewFocusHeldRef.current = false;
    }
  }, [isOpen]);

  // Keybind capture listener for Super-Concentration key
  useEffect(() => {
    if (!isOpen || !isCapturingFocusKey) return;

    const handleCaptureKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.code === 'Escape') {
        setIsCapturingFocusKey(false);
        return;
      }
      if (e.code === 'KeyK') {
        return;
      }
      onUpdateSettings({ superFocusKey: e.code });
      setIsCapturingFocusKey(false);
    };

    window.addEventListener('keydown', handleCaptureKeyDown, true);
    return () => window.removeEventListener('keydown', handleCaptureKeyDown, true);
  }, [isOpen, isCapturingFocusKey, onUpdateSettings]);

  // Allow holding the configured key inside Settings Modal to test Super-Concentration live
  useEffect(() => {
    if (!isOpen || !settings.superFocusEnabled || isCapturingFocusKey) return;

    const handleModalKeyDown = (e: KeyboardEvent) => {
      if (e.code === settings.superFocusKey && !e.repeat) {
        setPreviewFocusHeld(true);
      }
    };
    const handleModalKeyUp = (e: KeyboardEvent) => {
      if (e.code === settings.superFocusKey) {
        setPreviewFocusHeld(false);
      }
    };
    const handleModalBlur = () => {
      setPreviewFocusHeld(false);
    };

    window.addEventListener('keydown', handleModalKeyDown);
    window.addEventListener('keyup', handleModalKeyUp);
    window.addEventListener('blur', handleModalBlur);
    return () => {
      window.removeEventListener('keydown', handleModalKeyDown);
      window.removeEventListener('keyup', handleModalKeyUp);
      window.removeEventListener('blur', handleModalBlur);
    };
  }, [isOpen, settings.superFocusEnabled, settings.superFocusKey, isCapturingFocusKey]);

  // Track release timestamp for 2.0s Ease-In fade-out inside Preview
  useEffect(() => {
    const wasHeld = prevPreviewFocusHeldRef.current;
    prevPreviewFocusHeldRef.current = previewFocusHeld;

    if (!wasHeld && previewFocusHeld) {
      previewFarFadeStartRef.current = null;
      setPreviewFarFadeElapsed(null);
    } else if (wasHeld && !previewFocusHeld) {
      const now = performance.now();
      previewFarFadeStartRef.current = now;
      setPreviewFarFadeElapsed(0);
    }
  }, [previewFocusHeld]);

  // Sync Super-Concentration preview audio while testing inside the Settings Modal
  useEffect(() => {
    const modalAudioActive =
      isOpen && settings.enabled && settings.superFocusEnabled && previewFocusHeld;
    if (modalAudioActive) {
      wasModalAudioActiveRef.current = true;
      setSuperFocusAudioActive(true, {
        sculkEnabled: settings.sculkSoundEnabled,
        heartbeatEnabled: settings.superFocusHeartbeatEnabled,
      });
    } else if (wasModalAudioActiveRef.current) {
      wasModalAudioActiveRef.current = false;
      setSuperFocusAudioActive(false, {
        sculkEnabled: settings.sculkSoundEnabled,
        heartbeatEnabled: settings.superFocusHeartbeatEnabled,
      });
    }
  }, [
    isOpen,
    settings.enabled,
    settings.superFocusEnabled,
    settings.sculkSoundEnabled,
    settings.superFocusHeartbeatEnabled,
    previewFocusHeld,
  ]);

  useEffect(() => {
    return () => {
      if (wasModalAudioActiveRef.current) {
        wasModalAudioActiveRef.current = false;
        setSuperFocusAudioActive(false, {
          sculkEnabled: false,
          heartbeatEnabled: false,
        });
      }
    };
  }, []);

  // Animate previewFocusProgress & 2.0s Ease-In distant fade inside Preview
  useEffect(() => {
    const needsAnim =
      previewFocusHeld || previewFocusProgressRef.current > 0 || previewFarFadeStartRef.current !== null;
    if (!isOpen || !needsAnim) return;

    let rafId = 0;
    let last = performance.now();

    const step = (now: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;

      const targetFocus: 0 | 1 = previewFocusHeld ? 1 : 0;
      const anim = previewFocusAnimRef.current;
      let stillGoing = false;

      if (anim.target !== targetFocus) {
        anim.target = targetFocus;
        anim.from = previewFocusProgressRef.current;
        anim.u = 0;
      }

      if (anim.u < 1) {
        const durationSec = anim.target === 1 ? 0.28 : 0.34;
        anim.u = Math.min(1, anim.u + dtSec / durationSec);
        const next =
          anim.target === 1
            ? anim.from + (1 - anim.from) * easeOutCubic(anim.u)
            : anim.from * (1 - easeOutCubic(anim.u));
        previewFocusProgressRef.current = next;
        setPreviewFocusProgress(next);
        if (anim.u < 1) stillGoing = true;
      }

      if (previewFarFadeStartRef.current !== null) {
        const elapsed = Math.max(0, now - previewFarFadeStartRef.current);
        if (elapsed >= SUPER_FOCUS_FADE_OUT_MS + 35) {
          previewFarFadeStartRef.current = null;
          setPreviewFarFadeElapsed(null);
        } else {
          setPreviewFarFadeElapsed(elapsed);
          stillGoing = true;
        }
      }

      if (stillGoing || previewFocusHeld) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, previewFocusHeld, previewFarFadeElapsed !== null]);

  useEffect(() => {
    if (demoFlashUntil <= Date.now()) return;
    const ms = Math.max(16, demoFlashUntil - Date.now() + 20);
    const id = window.setTimeout(() => setNowTick(Date.now()), ms);
    return () => window.clearTimeout(id);
  }, [demoFlashUntil]);

  useEffect(() => {
    if (!activeApproach) return;
    let rafId = 0;

    const tick = () => {
      const now = Date.now();
      setApproachNow(now);
      if (now < activeApproach.startTime + activeApproach.durationMs) {
        rafId = requestAnimationFrame(tick);
      } else {
        setActiveApproach(null);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [activeApproach]);

  const effectiveFov = computeFocusEffectiveFov(settings, previewFocusProgress);
  const effectiveTilt = computeEffectiveTiltDeg(settings, cameraPitch);
  const focusKeyLabel = formatKeyCodeLabel(settings.superFocusKey);
  const activePreviewMode = PREVIEW_MARKER_MODES[previewModeIdx] ?? PREVIEW_MARKER_MODES[0];
  const currentGroupCount =
    customGroupCount ?? (activePreviewMode.clusterCount >= 2 ? activePreviewMode.clusterCount : 1);

  const [lastJoinDirSign, setLastJoinDirSign] = useState<-1 | 1>(1);

  const triggerDirectionalJoin = (side: 'left' | 'right') => {
    if (activePreviewMode.clusterCount < 0) {
      setPreviewModeIdx(1);
    }
    const base =
      customGroupCount ?? (activePreviewMode.clusterCount >= 2 ? activePreviewMode.clusterCount : 1);
    const nextCount = base >= 8 ? 2 : base + 1;
    setCustomGroupCount(nextCount);

    // Visual screen-X tangent for +bearing is (-sin(clusterRad)):
    // when tangentX < 0, increasing bearing (+1) moves LEFT on screen.
    const clusterDelta = shortestSignedAngle(225, cameraYaw);
    const clusterRad = ((clusterDelta - 90) * Math.PI) / 180;
    const tangentX = -Math.sin(clusterRad);
    const leftBearingSign: -1 | 1 = Math.abs(tangentX) > 0.15 ? (tangentX < 0 ? 1 : -1) : -1;
    const dirSign: -1 | 1 = side === 'left' ? leftBearingSign : (-leftBearingSign as -1 | 1);
    setLastJoinDirSign(dirSign);

    const now = Date.now();
    setApproachNow(now);
    setActiveApproach({
      botIndex: nextCount - 1,
      startBearing: normalizeAngle360(225 + dirSign * 14),
      endBearing: normalizeAngle360(225 + dirSign * 1.6),
      startTime: now,
      durationMs: 420,
    });
  };

  const previewMarkers: ComputedMarker[] = useMemo(() => {
    const now = Date.now();
    if (activePreviewMode.clusterCount < 0) return [];

    const farAlpha = previewFocusHeld
      ? 1
      : previewFarFadeElapsed !== null
        ? computeEaseInFadeMultiplier(previewFarFadeElapsed)
        : 0;
    const showPreviewFarIps = farAlpha > 0.01;
    const halfFov = effectiveFov / 2;
    const isFlashingNow = Date.now() < demoFlashUntil;

    const buildIpsMarker = (): ComputedMarker => {
      const farBearing = normalizeAngle360(cameraYaw + 138);
      const deltaYaw = shortestSignedAngle(farBearing, cameraYaw);
      const absDelta = Math.abs(deltaYaw);
      let fovAlpha = 1;
      if (settings.fovOcclusionEnabled) {
        if (absDelta <= halfFov - 3) fovAlpha = 0;
        else if (absDelta >= halfFov + 3) fovAlpha = 1;
        else fovAlpha = (absDelta - (halfFov - 3)) / 6;
      }

      return {
        bot: {
          id: 'demo-far-ips',
          name: 'FarScout',
          color: '#38BDF8',
          hairColor: '#0369A1',
          x: 0,
          z: 0,
          lastSoundKind: 'Шаги',
        },
        record: {
          botId: 'demo-far-ips',
          detectedAt: 0,
          flashUntil: isFlashingNow ? 1 : 0,
          solidUntil: 90_000,
          expiresAt: 600_000,
          lastSoundKind: 'Шаги',
        },
        bearing: farBearing,
        deltaYaw,
        distance: 112,
        inFov: settings.fovOcclusionEnabled && absDelta <= halfFov,
        fovAlpha,
        isFlashing: isFlashingNow,
        visibleOnCompass: fovAlpha > 0.01,
        decayAlpha: farAlpha,
        isInSolidWindow: true,
        remainingMs: 540_000,
        solidRemainingMs: 80_000,
        isAnonymousIps: true,
        farFadeAlpha: farAlpha,
      };
    };

    // Use live world targets only when in standard mode with no custom group test active
    if (
      customGroupCount === null &&
      activePreviewMode.clusterCount === 0 &&
      liveMarkers.length > 0 &&
      demoFlashUntil <= now
    ) {
      if (showPreviewFarIps && !liveMarkers.some((m) => m.isAnonymousIps)) {
        return [...liveMarkers, buildIpsMarker()];
      }
      return liveMarkers;
    }

    const demoSpecs =
      currentGroupCount >= 2
        ? [
            ...Array.from({ length: currentGroupCount }).map((_, idx) => {
              const dists = [14, 19, 24, 29, 34, 38, 41, 44];
              // Place base members slightly offset away from the incoming joiner side, and settle joiner at dirSign * 1.6
              const isLast = idx === currentGroupCount - 1;
              const settledOffset = isLast
                ? lastJoinDirSign * 1.6
                : currentGroupCount === 2
                  ? -lastJoinDirSign * 1.6
                  : -1.5 + (3.0 * idx) / Math.max(1, currentGroupCount - 1);
              let bearing = normalizeAngle360(225 + settledOffset);

              if (activeApproach && activeApproach.botIndex === idx) {
                const t = Math.max(
                  0,
                  Math.min(1, (approachNow - activeApproach.startTime) / activeApproach.durationMs),
                );
                const ease = 1 - Math.pow(1 - t, 2);
                const delta = shortestSignedAngle(
                  activeApproach.endBearing,
                  activeApproach.startBearing,
                );
                bearing = normalizeAngle360(activeApproach.startBearing + delta * ease);
              }

              return {
                id: `demo-grp-${idx}`,
                name: isLast && activeApproach ? 'Joiner' : `Squad_${idx + 1}`,
                color: isLast && activeApproach ? '#F59E0B' : '#22D3EE',
                hairColor: isLast && activeApproach ? '#92400E' : '#0E7490',
                bearing,
                distance: dists[idx % dists.length],
              };
            }),
            {
              id: 'demo-solo',
              name: 'Steve_Miner',
              color: '#F59E0B',
              hairColor: '#92400E',
              bearing: 108,
              distance: 18,
            },
          ]
        : [
            { id: 'demo-1', name: 'Alex_PvP', color: '#22D3EE', hairColor: '#0E7490', bearing: 225, distance: 26 },
            { id: 'demo-2', name: 'Steve_Miner', color: '#F59E0B', hairColor: '#92400E', bearing: 108, distance: 14 },
            { id: 'demo-3', name: 'WardenBait', color: '#F43F5E', hairColor: '#881337', bearing: 170, distance: 35 },
          ];

    const computed: ComputedMarker[] = demoSpecs.map((spec) => {
      const deltaYaw = shortestSignedAngle(spec.bearing, cameraYaw);
      const absDelta = Math.abs(deltaYaw);
      let fovAlpha = 1;
      if (settings.fovOcclusionEnabled) {
        if (absDelta <= halfFov - 3) fovAlpha = 0;
        else if (absDelta >= halfFov + 3) fovAlpha = 1;
        else fovAlpha = (absDelta - (halfFov - 3)) / 6;
      }

      return {
        bot: {
          id: spec.id,
          name: spec.name,
          color: spec.color,
          hairColor: spec.hairColor,
          x: 0,
          z: 0,
          lastSoundKind: 'Шаги',
        },
        record: {
          botId: spec.id,
          detectedAt: 0,
          flashUntil: isFlashingNow ? 1 : 0,
          solidUntil: 90_000,
          expiresAt: 600_000,
          lastSoundKind: 'Шаги',
        },
        bearing: spec.bearing,
        deltaYaw,
        distance: spec.distance,
        inFov: settings.fovOcclusionEnabled && absDelta <= halfFov,
        fovAlpha,
        isFlashing: isFlashingNow,
        visibleOnCompass: fovAlpha > 0.01,
        decayAlpha: 1,
        isInSolidWindow: true,
        remainingMs: 540_000,
        solidRemainingMs: 80_000,
      };
    });

    if (showPreviewFarIps) {
      computed.push(buildIpsMarker());
    }

    return computed;
  }, [
    activePreviewMode.clusterCount,
    customGroupCount,
    currentGroupCount,
    lastJoinDirSign,
    activeApproach,
    approachNow,
    liveMarkers,
    demoFlashUntil,
    nowTick,
    effectiveFov,
    cameraYaw,
    settings.fovOcclusionEnabled,
    previewFocusHeld,
    previewFarFadeElapsed,
  ]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[1040px] max-h-[90vh] flex flex-col bg-[#071018] border border-[#22D3EE]/30 rounded-xl shadow-[0_24px_70px_rgba(0,0,0,0.9)] overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#22D3EE]/15 bg-[#050B11]">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-4 h-4 text-[#22D3EE]" />
            <h2 className="text-sm sm:text-base font-bold text-[#E6F1F5]">
              Настройки Sculk Compass HUD
            </h2>
            <span className="hidden sm:inline font-mono text-[11px] px-2 py-0.5 rounded bg-[#0D212D] border border-[#22D3EE]/25 text-[#67E8F9]">
              Клавиша K
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onResetDefaults}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0B1924] hover:bg-[#112636] border border-[#1E3A4C] text-xs text-[#9AB5C1] hover:text-[#E6F1F5] transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Сбросить</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F2C38] hover:bg-[#143B4B] border border-[#22D3EE]/35 text-xs font-semibold text-[#67E8F9] transition-colors"
            >
              <span>Готово</span>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Two-Column Body: LEFT = Settings, RIGHT = Live Compass Preview */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
          {/* LEFT COLUMN: All Mod Settings */}
          <div className="lg:col-span-6 overflow-y-auto p-5 space-y-5 border-b lg:border-b-0 lg:border-r border-[#172B38]">
            {/* Visual & North Arrow */}
            <section className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                  Вид компаса и стрелка севера
                </h3>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ enabled: !settings.enabled })}
                  className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    settings.enabled
                      ? 'bg-[#103242] border-[#22D3EE]/50 text-[#67E8F9]'
                      : 'bg-[#08121B] border-[#1A3040] text-[#7D9AA6]'
                  }`}
                >
                  Компас: {settings.enabled ? 'ВКЛ' : 'ВЫКЛ'}
                </button>
              </div>

              <div>
                <label className="block text-xs text-[#9AB5C1] mb-1.5">
                  Буквы сторон света
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#050A0F] border border-[#172B38]">
                  {(
                    [
                      { id: 'ru', label: 'С / В / Ю / З' },
                      { id: 'en', label: 'N / E / S / W' },
                      { id: 'dual', label: 'Оба (С·N)' },
                    ] as { id: CardinalLocale; label: string }[]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onUpdateSettings({ locale: item.id })}
                      className={`py-1.5 px-2 rounded-md font-mono text-[11px] font-medium transition-colors ${
                        settings.locale === item.id
                          ? 'bg-[#122D3C] text-[#22D3EE]'
                          : 'text-[#7D9AA6] hover:text-[#D8E2E8]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#8CA8B5]">Прозрачность стрелки севера</span>
                  <span className="font-mono text-[#22D3EE]">
                    {Math.round(settings.northArrowOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.northArrowOpacity}
                  onChange={(e) =>
                    onUpdateSettings({ northArrowOpacity: Number(e.target.value) })
                  }
                  className="w-full sculk-slider"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#8CA8B5]">Прозрачность внутреннего круга</span>
                  <span className="font-mono text-[#22D3EE]">
                    {Math.round(settings.bgOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={0.95}
                  step={0.05}
                  value={settings.bgOpacity}
                  onChange={(e) => onUpdateSettings({ bgOpacity: Number(e.target.value) })}
                  className="w-full sculk-slider"
                />
              </div>

              <div>
                <label className="block text-xs text-[#9AB5C1] mb-1.5">
                  Качество рендера компаса
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#050A0F] border border-[#172B38]">
                  {QUALITY_OPTIONS.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => onUpdateSettings({ qualityMode: q.id })}
                      className={`py-1.5 px-2 rounded-md text-[11px] font-semibold transition-colors ${
                        settings.qualityMode === q.id
                          ? 'bg-[#122D3C] text-[#22D3EE]'
                          : 'text-[#7D9AA6] hover:text-[#D8E2E8]'
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#8CA8B5]">Масштаб</span>
                  <span className="font-mono text-[#22D3EE]">
                    {settings.scale.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.75}
                  max={1.6}
                  step={0.05}
                  value={settings.scale}
                  onChange={(e) => onUpdateSettings({ scale: Number(e.target.value) })}
                  className="w-full sculk-slider"
                />
              </div>

              <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#050A0F] border border-[#172B38]">
                <div>
                  <div className="text-xs font-medium text-[#D6CFBE]">Позиция на HUD</div>
                  <div className="font-mono text-[11px] text-[#7D9AA6] tabular-nums">
                    X {Math.round(settings.hudX * 100)}% · Y {Math.round(settings.hudY * 100)}%
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ hudX: DEFAULT_HUD_X, hudY: DEFAULT_HUD_Y })
                    }
                    title="Вернуть компас в стандартный центр над хотбаром"
                    className="flex items-center gap-1 px-2 py-1.5 rounded-md bg-[#091520] hover:bg-[#102333] border border-[#1A3344] text-[11px] text-[#9AB5C1] transition-colors"
                  >
                    <Crosshair className="w-3 h-3 text-[#22D3EE]" />
                    <span>Центр</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenHudEditor}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#103242] hover:bg-[#16445A] border border-[#22D3EE]/50 text-[11px] font-semibold text-[#67E8F9] transition-colors"
                  >
                    <Move className="w-3.5 h-3.5" />
                    <span>Редактор HUD</span>
                  </button>
                </div>
              </div>
            </section>

            {/* Dynamic vs Manual Tilt */}
            <section className="pt-4 border-t border-[#152836] space-y-3.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                Наклон компаса (3D)
              </h3>

              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#050A0F] border border-[#172B38]">
                {(
                  [
                    { id: 'dynamic', label: 'Динамический' },
                    { id: 'manual', label: 'Ручной' },
                  ] as { id: TiltMode; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onUpdateSettings({ tiltMode: item.id })}
                    className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors ${
                      settings.tiltMode === item.id
                        ? 'bg-[#122D3C] text-[#22D3EE]'
                        : 'text-[#7D9AA6] hover:text-[#D8E2E8]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#8CA8B5]">
                    {settings.tiltMode === 'dynamic'
                      ? 'Базовый наклон на горизонте (50°–65°)'
                      : 'Фиксированный наклон (50°–65°)'}
                  </span>
                  <span className="font-mono text-[#22D3EE]">
                    {settings.tiltDeg}°
                    {settings.tiltMode === 'dynamic' ? ` → ${effectiveTilt.toFixed(1)}°` : ''}
                  </span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={65}
                  step={1}
                  value={settings.tiltDeg}
                  onChange={(e) => onUpdateSettings({ tiltDeg: Number(e.target.value) })}
                  className="w-full sculk-slider"
                />
                {settings.tiltMode === 'dynamic' && (
                  <p className="mt-1 text-[10px] text-[#7D9AA6] font-mono">
                    Кривая: вверх ≤ -10° → 65° · горизонт 0° → {settings.tiltDeg}° · вниз +75° → 30°
                  </p>
                )}
              </div>
            </section>

            {/* FOV & Acoustics */}
            <section className="pt-4 border-t border-[#152836] space-y-3.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                FOV и акустика меток
              </h3>

              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#050A0F] border border-[#172B38]">
                {(
                  [
                    { id: 'auto', label: 'FOV: Авто (игра)' },
                    { id: 'manual', label: 'FOV: Вручную' },
                  ] as { id: FovMode; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onUpdateSettings({ fovMode: item.id })}
                    className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors ${
                      settings.fovMode === item.id
                        ? 'bg-[#122D3C] text-[#22D3EE]'
                        : 'text-[#7D9AA6] hover:text-[#D8E2E8]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {settings.fovMode === 'auto' ? (
                <div className="grid grid-cols-4 gap-1">
                  {CLIENT_FOV_PRESETS.map((preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => onUpdateSettings({ gameClientFov: preset.value })}
                      className={`py-1 px-1 rounded border font-mono text-[10px] transition-colors ${
                        settings.gameClientFov === preset.value
                          ? 'bg-[#102836] border-[#22D3EE]/50 text-[#67E8F9]'
                          : 'bg-[#060C12] border-[#172B38] text-[#7D9AA6] hover:text-[#D8E2E8]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              ) : (
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#8CA8B5]">Ручной FOV компаса</span>
                    <span className="font-mono text-[#22D3EE]">{settings.manualFov}°</span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={120}
                    step={1}
                    value={settings.manualFov}
                    onChange={(e) => onUpdateSettings({ manualFov: Number(e.target.value) })}
                    className="w-full sculk-slider"
                  />
                </div>
              )}

              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-xs text-[#B5CAD3]">Скрывать метку внутри FOV</span>
                <input
                  type="checkbox"
                  checked={settings.fovOcclusionEnabled}
                  onChange={(e) =>
                    onUpdateSettings({ fovOcclusionEnabled: e.target.checked })
                  }
                  className="accent-[#22D3EE] w-4 h-4 rounded cursor-pointer"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#8CA8B5]">Слух</span>
                    <span className="font-mono text-[#14B8A6]">{settings.hearingRadius}м</span>
                  </div>
                  <input
                    type="range"
                    min={16}
                    max={64}
                    step={1}
                    value={settings.hearingRadius}
                    onChange={(e) => onUpdateSettings({ hearingRadius: Number(e.target.value) })}
                    className="w-full sculk-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#8CA8B5]">Сброс</span>
                    <span className="font-mono text-[#F59E0B]">{settings.resetDistance}м</span>
                  </div>
                  <input
                    type="range"
                    min={30}
                    max={80}
                    step={1}
                    value={settings.resetDistance}
                    onChange={(e) => onUpdateSettings({ resetDistance: Number(e.target.value) })}
                    className="w-full sculk-slider"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#8CA8B5]">Мигание</span>
                    <span className="font-mono text-[#22D3EE]">
                      {(settings.flashDurationMs / 1000).toFixed(2)}с
                    </span>
                  </div>
                  <input
                    type="range"
                    min={300}
                    max={1000}
                    step={50}
                    value={settings.flashDurationMs}
                    onChange={(e) =>
                      onUpdateSettings({ flashDurationMs: Number(e.target.value) })
                    }
                    className="w-full sculk-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#8CA8B5]">Таймер</span>
                    <span className="font-mono text-[#22D3EE]">
                      {settings.retentionMinutes} мин
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={15}
                    step={1}
                    value={settings.retentionMinutes}
                    onChange={(e) =>
                      onUpdateSettings({ retentionMinutes: Number(e.target.value) })
                    }
                    className="w-full sculk-slider"
                  />
                </div>
              </div>
            </section>

            {/* Super-Concentration (Hold Key) */}
            <section className="pt-4 border-t border-[#152836] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                  Супер-концентрация
                </h3>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ superFocusEnabled: !settings.superFocusEnabled })}
                  className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    settings.superFocusEnabled
                      ? 'bg-[#103242] border-[#22D3EE]/50 text-[#67E8F9]'
                      : 'bg-[#08121B] border-[#1A3040] text-[#7D9AA6]'
                  }`}
                >
                  {settings.superFocusEnabled ? 'ВКЛ' : 'ВЫКЛ'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#050A0F] border border-[#172B38]">
                <div>
                  <div className="text-xs font-medium text-[#D6CFBE]">Клавиша удержания</div>
                  <div className="font-mono text-[10px] text-[#7D9AA6]">
                    Удерживайте для фокуса и поиска ИПС
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCapturingFocusKey((v) => !v)}
                  className={`px-3 py-1.5 rounded-md border font-mono text-xs font-semibold transition-colors whitespace-nowrap ${
                    isCapturingFocusKey
                      ? 'bg-[#163F52] border-[#22D3EE] text-[#E6F1F5]'
                      : 'bg-[#0B1B26] hover:bg-[#112A3A] border-[#22D3EE]/40 text-[#67E8F9]'
                  }`}
                >
                  {isCapturingFocusKey ? 'Нажмите клавишу...' : focusKeyLabel}
                </button>
              </div>

              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-xs text-[#B5CAD3]">Сердцебиение Вардена (рандом, реверб)</span>
                <input
                  type="checkbox"
                  checked={settings.superFocusHeartbeatEnabled}
                  onChange={(e) =>
                    onUpdateSettings({ superFocusHeartbeatEnabled: e.target.checked })
                  }
                  className="accent-[#22D3EE] w-4 h-4 rounded cursor-pointer"
                />
              </label>

              <p className="font-mono text-[10px] leading-relaxed text-[#7D9AA6]">
                FOV -25% · Видит всех до {settings.resetDistance * 3}м без звука (до {settings.resetDistance}м игрок, {settings.resetDistance}–{settings.resetDistance * 3}м «ИПС»)
              </p>
            </section>

            {/* Sculk Audio */}
            <section className="pt-4 border-t border-[#152836] space-y-2.5">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-xs text-[#B5CAD3]">Стерео-звук скалка при сигнале</span>
                <input
                  type="checkbox"
                  checked={settings.sculkSoundEnabled}
                  onChange={(e) =>
                    onUpdateSettings({ sculkSoundEnabled: e.target.checked })
                  }
                  className="accent-[#22D3EE] w-4 h-4 rounded cursor-pointer"
                />
              </label>

              {settings.sculkSoundEnabled && (
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#8CA8B5]">Громкость скалк-сигнала</span>
                    <span className="font-mono text-[#22D3EE]">
                      {Math.round(settings.sculkSoundVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={0.4}
                    step={0.01}
                    value={settings.sculkSoundVolume}
                    onChange={(e) =>
                      onUpdateSettings({ sculkSoundVolume: Number(e.target.value) })
                    }
                    className="w-full sculk-slider"
                  />
                </div>
              )}
            </section>
          </div>

          {/* RIGHT COLUMN: Dedicated Live Compass Preview */}
          <div className="lg:col-span-6 flex flex-col justify-between p-5 bg-[#04080D]">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                Превью компаса
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {settings.superFocusEnabled && (
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      try {
                        e.currentTarget.setPointerCapture(e.pointerId);
                      } catch {
                        // Ignore capture error
                      }
                      setPreviewFocusHeld(true);
                    }}
                    onPointerUp={() => setPreviewFocusHeld(false)}
                    onPointerCancel={() => setPreviewFocusHeld(false)}
                    onLostPointerCapture={() => setPreviewFocusHeld(false)}
                    title={`Удерживайте кнопку или клавишу ${focusKeyLabel} для проверки ИПС 112м и 2с угасания`}
                    className={`flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-semibold transition-colors select-none whitespace-nowrap ${
                      previewFocusHeld
                        ? 'bg-[#103848] border-[#22D3EE] text-[#E6F1F5]'
                        : 'bg-[#0D2330] hover:bg-[#133244] border-[#22D3EE]/35 text-[#67E8F9]'
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    <span>Удерж. [{focusKeyLabel}]: ИПС</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => triggerDirectionalJoin('left')}
                  title="Запустить анимацию входа игрока в группу с левой стороны"
                  className="px-2 py-1 rounded border border-[#22D3EE]/35 bg-[#0D2330] hover:bg-[#133244] text-[11px] font-medium text-[#67E8F9] transition-colors"
                >
                  +1 слева
                </button>
                <button
                  type="button"
                  onClick={() => triggerDirectionalJoin('right')}
                  title="Запустить анимацию входа игрока в группу с правой стороны"
                  className="px-2 py-1 rounded border border-[#22D3EE]/35 bg-[#0D2330] hover:bg-[#133244] text-[11px] font-medium text-[#67E8F9] transition-colors"
                >
                  +1 справа
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCustomGroupCount(null);
                    setActiveApproach(null);
                    setPreviewModeIdx((idx) => (idx + 1) % PREVIEW_MARKER_MODES.length);
                  }}
                  className={`px-2 py-1 rounded border text-[11px] font-medium transition-colors ${
                    activePreviewMode.clusterCount >= 0
                      ? 'bg-[#102836] border-[#22D3EE]/40 text-[#67E8F9]'
                      : 'bg-[#08121B] border-[#1A3040] text-[#7D9AA6]'
                  }`}
                >
                  {customGroupCount !== null ? `Гр. (${customGroupCount})` : activePreviewMode.label}
                </button>
                <button
                  type="button"
                  onClick={() => setDemoFlashUntil(Date.now() + settings.flashDurationMs)}
                  className="flex items-center gap-1 px-2 py-1 rounded border border-[#22D3EE]/35 bg-[#0D2330] hover:bg-[#133244] text-[11px] font-medium text-[#67E8F9] transition-colors"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Мигание</span>
                </button>
              </div>
            </div>

            {/* Live Compass Stage */}
            <div className="relative flex-1 min-h-[260px] flex flex-col items-center justify-center rounded-xl border border-[#172B38] bg-[radial-gradient(circle_at_50%_45%,rgba(20,184,166,0.12),rgba(4,9,14,0.96)_72%)] overflow-hidden">
              {previewFocusProgress > 0.005 && (
                <div
                  className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_50%_50%,transparent_34%,rgba(4,18,26,0.45)_70%,rgba(2,10,16,0.88)_100%)] shadow-[inset_0_0_64px_rgba(20,184,166,0.32)]"
                  style={{ opacity: previewFocusProgress }}
                />
              )}

              <div className="absolute top-3 left-3 right-3 flex items-center justify-between font-mono text-[10px] text-[#7D9AA6] z-10">
                <span>
                  {QUALITY_OPTIONS.find((q) => q.id === settings.qualityMode)?.label} · Yaw{' '}
                  {Math.round(normalizeAngle360(cameraYaw))}° · FOV{' '}
                  <strong className={previewFocusProgress > 0.05 ? 'text-[#22D3EE]' : 'text-[#D6CFBE]'}>
                    {Math.round(effectiveFov)}°
                  </strong>
                </span>
                <span>
                  Pitch {cameraPitch > 0 ? `+${Math.round(cameraPitch)}` : Math.round(cameraPitch)}° · Наклон{' '}
                  <strong className="text-[#22D3EE]">{effectiveTilt.toFixed(1)}°</strong>
                </span>
              </div>

              <div className="relative z-10 py-2 flex items-center justify-center min-h-[224px]">
                {settings.enabled ? (
                  <SculkCompass3D
                    cameraYaw={cameraYaw}
                    cameraPitch={cameraPitch}
                    markers={previewMarkers}
                    settings={settings}
                    maxScale={1.15}
                    focusProgress={previewFocusProgress}
                  />
                ) : (
                  <span className="font-mono text-xs text-[#6B8E9B]">Компас выключен</span>
                )}
              </div>
            </div>

            {/* Interactive Camera Preview Test Sliders */}
            <div className="mt-4 space-y-3 pt-3 border-t border-[#152836]">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#8CA8B5]">Проверка поворота (Yaw)</span>
                  <span className="font-mono text-[#22D3EE]">
                    {Math.round(normalizeAngle360(cameraYaw))}°
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={359}
                  value={Math.round(normalizeAngle360(cameraYaw))}
                  onChange={(e) => onChangeYaw(Number(e.target.value))}
                  className="w-full sculk-slider"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#8CA8B5]">Проверка взгляда вверх/вниз (Pitch)</span>
                  <span className="font-mono text-[#67E8F9]">
                    {cameraPitch > 0 ? `+${Math.round(cameraPitch)}` : Math.round(cameraPitch)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={-80}
                  max={80}
                  value={Math.round(cameraPitch)}
                  onChange={(e) => onChangePitch(Number(e.target.value))}
                  className="w-full sculk-slider"
                />
                <div className="grid grid-cols-3 gap-1.5 mt-1.5">
                  {[
                    { label: 'Вверх (-10°)', val: -10 },
                    { label: 'Горизонт (0°)', val: 0 },
                    { label: 'Вниз (+75°)', val: 75 },
                  ].map((p) => (
                    <button
                      key={p.val}
                      type="button"
                      onClick={() => onChangePitch(p.val)}
                      className={`py-1 px-2 rounded border font-mono text-[10px] transition-colors ${
                        Math.abs(cameraPitch - p.val) <= 4
                          ? 'bg-[#102836] border-[#22D3EE]/50 text-[#67E8F9]'
                          : 'bg-[#060C12] border-[#172B38] text-[#7D9AA6] hover:text-[#D8E2E8]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
