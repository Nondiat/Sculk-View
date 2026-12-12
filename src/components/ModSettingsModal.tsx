import React, { useMemo, useState } from 'react';
import { Sliders, X, RotateCcw, Sparkles } from 'lucide-react';
import type {
  CardinalLocale,
  CompassSettings,
  ComputedMarker,
  FovMode,
  TiltMode,
} from '../types/compass';
import {
  computeEffectiveTiltDeg,
  getEffectiveFov,
  normalizeAngle360,
  shortestSignedAngle,
} from '../utils/compassMath';
import { SculkCompass3D } from './SculkCompass3D';

interface ModSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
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

export const ModSettingsModal: React.FC<ModSettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onResetDefaults,
  cameraYaw,
  cameraPitch,
  onChangeYaw,
  onChangePitch,
  liveMarkers,
}) => {
  const [showDemoMarkers, setShowDemoMarkers] = useState(true);
  const [demoFlashUntil, setDemoFlashUntil] = useState(0);

  const effectiveFov = getEffectiveFov(settings);
  const effectiveTilt = computeEffectiveTiltDeg(settings, cameraPitch);

  const previewMarkers: ComputedMarker[] = useMemo(() => {
    if (!showDemoMarkers) return [];
    if (liveMarkers.length > 0 && demoFlashUntil <= Date.now()) {
      return liveMarkers;
    }

    const demoSpecs = [
      { id: 'demo-1', name: 'Alex_PvP', color: '#22D3EE', hairColor: '#0E7490', bearing: 225, distance: 26 },
      { id: 'demo-2', name: 'Steve_Miner', color: '#F59E0B', hairColor: '#92400E', bearing: 108, distance: 14 },
      { id: 'demo-3', name: 'WardenBait', color: '#F43F5E', hairColor: '#881337', bearing: 170, distance: 35 },
    ];

    const halfFov = effectiveFov / 2;
    const isFlashingNow = Date.now() < demoFlashUntil;

    return demoSpecs.map((spec) => {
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
  }, [showDemoMarkers, liveMarkers, demoFlashUntil, effectiveFov, cameraYaw, settings.fovOcclusionEnabled]);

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
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                Вид компаса и стрелка севера
              </h3>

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

              <div className="grid grid-cols-2 gap-3">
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
                    max={1.3}
                    step={0.05}
                    value={settings.scale}
                    onChange={(e) => onUpdateSettings({ scale: Number(e.target.value) })}
                    className="w-full sculk-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#8CA8B5]">Высота</span>
                    <span className="font-mono text-[#22D3EE]">{settings.offsetY} px</span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={56}
                    step={2}
                    value={settings.offsetY}
                    onChange={(e) => onUpdateSettings({ offsetY: Number(e.target.value) })}
                    className="w-full sculk-slider"
                  />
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
                    min={0.1}
                    max={0.3}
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
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                Превью компаса
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDemoMarkers((v) => !v)}
                  className={`px-2 py-1 rounded border text-[11px] font-medium transition-colors ${
                    showDemoMarkers
                      ? 'bg-[#102836] border-[#22D3EE]/40 text-[#67E8F9]'
                      : 'bg-[#08121B] border-[#1A3040] text-[#7D9AA6]'
                  }`}
                >
                  {showDemoMarkers ? 'Метки: Вкл' : 'Метки: Выкл'}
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
            <div className="relative flex-1 min-h-[250px] flex flex-col items-center justify-center rounded-xl border border-[#172B38] bg-[radial-gradient(circle_at_50%_45%,rgba(20,184,166,0.12),rgba(4,9,14,0.96)_72%)] overflow-hidden">
              <div className="absolute top-3 left-3 right-3 flex items-center justify-between font-mono text-[10px] text-[#7D9AA6]">
                <span>Yaw {Math.round(normalizeAngle360(cameraYaw))}°</span>
                <span>
                  Pitch {cameraPitch > 0 ? `+${Math.round(cameraPitch)}` : Math.round(cameraPitch)}° · Наклон{' '}
                  <strong className="text-[#22D3EE]">{effectiveTilt.toFixed(1)}°</strong>
                </span>
              </div>

              <div className="py-6">
                <SculkCompass3D
                  cameraYaw={cameraYaw}
                  cameraPitch={cameraPitch}
                  markers={previewMarkers}
                  settings={settings}
                />
              </div>

              {/* Subtle simulated hotbar bar below compass to visualize offsetY */}
              <div
                className="flex items-center gap-0.5 px-1.5 py-1 rounded border border-[#1B2F3C] bg-[#060C13]/85 opacity-60"
                style={{ marginTop: `${Math.max(4, Math.round(settings.offsetY * 0.45))}px` }}
              >
                {Array.from({ length: 9 }).map((_, idx) => (
                  <div
                    key={idx}
                    className={`w-5 h-5 border ${
                      idx === 1 ? 'border-[#22D3EE] bg-[#102634]' : 'border-[#162733] bg-[#09121B]'
                    }`}
                  />
                ))}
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
