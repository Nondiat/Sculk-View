import React, { useState } from 'react';
import {
  Volume2,
  Clock,
  RotateCcw,
  Eye,
  EyeOff,
  Sliders,
  Compass,
  BookOpen,
  Play,
  Pause,
  Footprints,
  X,
  Users,
  Move,
  UserPlus,
  MapPin,
  Trash2,
} from 'lucide-react';
import type {
  AcousticRipple,
  BotPlayer,
  CardinalLocale,
  CompassQualityMode,
  CompassSettings,
  ComputedMarker,
  FovMode,
  PlayerPosition,
  SoundKind,
  TiltMode,
} from '../types/compass';
import {
  computeBearingAndDistance,
  computeEffectiveTiltDeg,
  formatCountdown,
  formatKeyCodeLabel,
  getEffectiveFov,
  normalizeAngle360,
} from '../utils/compassMath';
import { PlayerHeadIcon } from './PlayerHeadIcon';
import { TacticalArena } from './TacticalArena';

interface InspectorPanelProps {
  selfPos: PlayerPosition;
  onResetPosition: () => void;
  cameraYaw: number;
  cameraPitch: number;
  onChangeYaw: (yaw: number) => void;
  onChangePitch: (pitch: number) => void;
  bots: BotPlayer[];
  markers: ComputedMarker[];
  ripples: AcousticRipple[];
  settings: CompassSettings;
  onUpdateSettings: (patch: Partial<CompassSettings>) => void;
  simTime: number;
  selectedBotId: string;
  onSelectBot: (botId: string) => void;
  onMoveBot: (botId: string, x: number, z: number) => void;
  onAddBot: (x?: number, z?: number) => void;
  onAddFarBot: () => void;
  onRemoveBot: (botId: string) => void;
  onTriggerSound: (botId: string, kind?: SoundKind) => void;
  onClusterBots: () => void;
  onOpenHudEditor: () => void;
  onAdvanceTime: (ms: number) => void;
  onClearDetections: () => void;
  lastFeedback: string | null;
  botsMoving: boolean;
  onToggleBotsMoving: () => void;
  autoFootsteps: boolean;
  onToggleAutoFootsteps: () => void;
  focusProgress: number;
  isSuperFocusActive: boolean;
  onHoldSuperFocus: (held: boolean) => void;
  onClose?: () => void;
}

type InspectorTab = 'arena' | 'settings' | 'fabric';

const SOUND_KINDS: SoundKind[] = ['Шаги', 'Удар', 'Еда', 'Копание'];

const CLIENT_FOV_PRESETS = [
  { label: 'Обычн. 70°', value: 70 },
  { label: '85°', value: 85 },
  { label: '95°', value: 95 },
  { label: 'Quake 110°', value: 110 },
];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  selfPos,
  onResetPosition,
  cameraYaw,
  cameraPitch,
  onChangeYaw,
  onChangePitch,
  bots,
  markers,
  ripples,
  settings,
  onUpdateSettings,
  simTime,
  selectedBotId,
  onSelectBot,
  onMoveBot,
  onAddBot,
  onAddFarBot,
  onRemoveBot,
  onTriggerSound,
  onClusterBots,
  onOpenHudEditor,
  onAdvanceTime,
  onClearDetections,
  lastFeedback,
  botsMoving,
  onToggleBotsMoving,
  autoFootsteps,
  onToggleAutoFootsteps,
  focusProgress,
  isSuperFocusActive,
  onHoldSuperFocus,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<InspectorTab>('arena');
  const [isAddingOnMap, setIsAddingOnMap] = useState<boolean>(false);
  const markerMap = new Map(markers.map((m) => [m.bot.id, m]));
  const effectiveFov = getEffectiveFov(settings);
  const effectiveTilt = computeEffectiveTiltDeg(settings, cameraPitch);
  const focusKeyLabel = formatKeyCodeLabel(settings.superFocusKey);

  return (
    <aside className="w-full h-full flex flex-col bg-[#081018] border border-[#22D3EE]/25 rounded-xl overflow-hidden shadow-[0_20px_60px_rgba(0,0,0,0.85)]">
      {/* Inspector Tab Switcher + optional close */}
      <div className="flex items-center border-b border-[#22D3EE]/15 bg-[#060C12] p-1 gap-1">
        <div className="flex-1 grid grid-cols-3 gap-1">
        <button
          type="button"
          onClick={() => setActiveTab('arena')}
          className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
            activeTab === 'arena'
              ? 'bg-[#102533] text-[#22D3EE]'
              : 'text-[#82A0AC] hover:text-[#D8E2E8]'
          }`}
        >
          <Compass className="w-3.5 h-3.5" />
          <span>Арена и цели</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
            activeTab === 'settings'
              ? 'bg-[#102533] text-[#22D3EE]'
              : 'text-[#82A0AC] hover:text-[#D8E2E8]'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>3D и FOV</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('fabric')}
          className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
            activeTab === 'fabric'
              ? 'bg-[#102533] text-[#22D3EE]'
              : 'text-[#82A0AC] hover:text-[#D8E2E8]'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Fabric 26.3</span>
        </button>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            title="Закрыть панель арены"
            className="p-2 rounded-lg text-[#82A0AC] hover:text-[#E6F1F5] hover:bg-[#102533] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {activeTab === 'arena' && (
          <>
            <TacticalArena
              selfPos={selfPos}
              cameraYaw={cameraYaw}
              bots={bots}
              markers={markers}
              ripples={ripples}
              settings={settings}
              simTime={simTime}
              selectedBotId={selectedBotId}
              onSelectBot={onSelectBot}
              onMoveBot={onMoveBot}
              onTriggerSound={(id) => onTriggerSound(id)}
              isAddingMode={isAddingOnMap}
              onPlaceBot={(x, z) => {
                onAddBot(x, z);
              }}
              isSuperFocusActive={isSuperFocusActive}
              focusProgress={focusProgress}
            />

            {/* Bot Movement Controls */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onToggleBotsMoving}
                className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border text-xs font-medium transition-colors ${
                  botsMoving
                    ? 'bg-[#102E3B] border-[#22D3EE]/50 text-[#67E8F9]'
                    : 'bg-[#0A1620] border-[#1B3140] text-[#9AB5C1] hover:text-[#E2ECEF]'
                }`}
              >
                {botsMoving ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{botsMoving ? 'Стоп движение' : 'Двигать игроков'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleAutoFootsteps}
                className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border text-xs font-medium transition-colors ${
                  autoFootsteps
                    ? 'bg-[#0E262E] border-[#14B8A6]/45 text-[#5EEAD4]'
                    : 'bg-[#0A1620] border-[#1B3140] text-[#7D9AA6] hover:text-[#E2ECEF]'
                }`}
              >
                <Footprints className="w-3.5 h-3.5" />
                <span>Авто-шаги: {autoFootsteps ? 'Вкл' : 'Выкл'}</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => onAddBot()}
                className="flex items-center justify-center gap-1 py-2 px-2 rounded-lg bg-[#0D2532] hover:bg-[#133548] border border-[#22D3EE]/35 text-xs font-semibold text-[#67E8F9] transition-colors whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>+ Игрок</span>
              </button>

              <button
                type="button"
                onClick={onAddFarBot}
                title="Поставить дальнюю цель (90–130м) для проверки режима ИПС"
                className="flex items-center justify-center gap-1 py-2 px-2 rounded-lg bg-[#0D2532] hover:bg-[#133548] border border-[#14B8A6]/40 text-xs font-semibold text-[#5EEAD4] transition-colors whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>+ ИПС 110м</span>
              </button>

              <button
                type="button"
                onClick={() => setIsAddingOnMap((v) => !v)}
                className={`flex items-center justify-center gap-1 py-2 px-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                  isAddingOnMap
                    ? 'bg-[#123A4A] border-[#22D3EE] text-[#E6F1F5]'
                    : 'bg-[#0A1620] hover:bg-[#102230] border-[#1B3140] text-[#9AB5C1] hover:text-[#E2ECEF]'
                }`}
              >
                <MapPin className="w-3.5 h-3.5 text-[#22D3EE]" />
                <span>{isAddingOnMap ? 'Готово' : 'На карту'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onClusterBots}
                className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-[#0D2532] hover:bg-[#133548] border border-[#22D3EE]/35 text-xs font-semibold text-[#67E8F9] transition-colors whitespace-nowrap"
              >
                <Users className="w-3.5 h-3.5" />
                <span>В сектор 5° ({bots.length})</span>
              </button>

              {settings.superFocusEnabled && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // Ignore capture error
                    }
                    onHoldSuperFocus(true);
                  }}
                  onPointerUp={() => onHoldSuperFocus(false)}
                  onPointerCancel={() => onHoldSuperFocus(false)}
                  onLostPointerCapture={() => onHoldSuperFocus(false)}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap select-none ${
                    isSuperFocusActive
                      ? 'bg-[#103848] border-[#22D3EE] text-[#E6F1F5]'
                      : 'bg-[#0A1620] hover:bg-[#102230] border-[#22D3EE]/35 text-[#67E8F9]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Удерж. [{focusKeyLabel}]</span>
                </button>
              )}
            </div>

            {lastFeedback && (
              <div className="px-3 py-2 rounded-lg bg-[#0D1C27] border border-[#22D3EE]/25 text-xs text-[#A5E8F3]">
                {lastFeedback}
              </div>
            )}

            {/* Quick Camera Yaw & Pitch Controls */}
            <div className="pt-3 border-t border-[#152836] space-y-3">
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-[#9AB5C1] font-medium">Поворот камеры (Yaw)</span>
                  <span className="font-mono text-[#22D3EE] font-semibold">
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
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-[#9AB5C1] font-medium">Взгляд вверх/вниз (Pitch)</span>
                  <span className="font-mono text-[#67E8F9] font-semibold">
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
                <div className="grid grid-cols-3 gap-1 mt-1.5">
                  {[
                    { label: 'Вверх (-10°)', val: -10 },
                    { label: 'Горизонт (0°)', val: 0 },
                    { label: 'Вниз (+75°)', val: 75 },
                  ].map((p) => (
                    <button
                      key={p.val}
                      type="button"
                      onClick={() => onChangePitch(p.val)}
                      className={`py-1 px-1 rounded border font-mono text-[10px] transition-colors ${
                        Math.abs(cameraPitch - p.val) <= 4
                          ? 'bg-[#102836] border-[#22D3EE]/50 text-[#67E8F9]'
                          : 'bg-[#060C12] border-[#172B38] text-[#7D9AA6] hover:text-[#D8E2E8]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between pt-2 text-[11px] text-[#7D9AA6]">
                  <span className="font-mono">
                    Позиция: X {selfPos.x.toFixed(1)} · Y {selfPos.y.toFixed(1)} · Z {selfPos.z.toFixed(1)}
                  </span>
                  <button
                    type="button"
                    onClick={onResetPosition}
                    className="px-2 py-0.5 rounded bg-[#0E1E29] hover:bg-[#142A39] border border-[#22D3EE]/20 text-[#9BD5E0] transition-colors"
                  >
                    В центр (0, 0)
                  </button>
                </div>
              </div>
            </div>

            {/* Active Targets & Timers */}
            <div className="pt-3 border-t border-[#152836] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#E2ECEF]">
                  Игроки ({bots.length}) · {markers.length} акт.
                </h3>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onAdvanceTime(30_000)}
                    title="Перемотать +30 секунд"
                    className="px-2 py-1 rounded bg-[#0E1E29] hover:bg-[#142A39] border border-[#22D3EE]/20 font-mono text-[11px] text-[#9BD5E0] transition-colors"
                  >
                    +30с
                  </button>
                  <button
                    type="button"
                    onClick={() => onAdvanceTime(60_000)}
                    title="Перемотать +1 минуту"
                    className="px-2 py-1 rounded bg-[#0E1E29] hover:bg-[#142A39] border border-[#22D3EE]/20 font-mono text-[11px] text-[#9BD5E0] transition-colors"
                  >
                    +1м
                  </button>
                  <button
                    type="button"
                    onClick={() => onAdvanceTime(300_000)}
                    title="Перемотать +5 минут"
                    className="px-2 py-1 rounded bg-[#0E1E29] hover:bg-[#142A39] border border-[#22D3EE]/20 font-mono text-[11px] text-[#9BD5E0] transition-colors"
                  >
                    +5м
                  </button>
                  <button
                    type="button"
                    onClick={onClearDetections}
                    title="Сбросить все активные метки"
                    className="p-1.5 rounded bg-[#0E1E29] hover:bg-[#142A39] border border-[#22D3EE]/20 text-[#9BD5E0] transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="divide-y divide-[#132431] border-y border-[#132431]">
                {bots.map((bot) => {
                  const marker = markerMap.get(bot.id);
                  const { bearing, distance } = computeBearingAndDistance(
                    bot.x,
                    bot.z,
                    selfPos.x,
                    selfPos.z,
                  );
                  const isBeyondReset = distance >= settings.resetDistance;
                  const isBeyondHearing = distance > settings.hearingRadius;

                  return (
                    <div
                      key={bot.id}
                      onClick={() => onSelectBot(bot.id)}
                      className={`py-2.5 px-2 transition-colors cursor-pointer ${
                        selectedBotId === bot.id ? 'bg-[#0C1B26]' : 'hover:bg-[#0A151E]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <PlayerHeadIcon
                            color={bot.color}
                            hairColor={bot.hairColor}
                            size={16}
                            className="shrink-0"
                          />
                          <span className="text-xs font-semibold text-[#E2ECEF] truncate">
                            {bot.name}
                          </span>
                          <span className="font-mono text-[11px] text-[#7896A3] shrink-0">
                            {Math.round(distance)}м · {Math.round(bearing)}°
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const nextKind =
                                SOUND_KINDS[Math.floor(Math.random() * SOUND_KINDS.length)];
                              onTriggerSound(bot.id, nextKind);
                            }}
                            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#0F2733] hover:bg-[#153646] border border-[#22D3EE]/30 text-[11px] font-medium text-[#67E8F9] transition-colors"
                          >
                            <Volume2 className="w-3 h-3" />
                            <span>Звук</span>
                          </button>
                          {bots.length > 1 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onRemoveBot(bot.id);
                              }}
                              title={`Удалить ${bot.name}`}
                              className="p-1.5 rounded bg-[#0C1822] hover:bg-[#2A1419] border border-[#1B3140] hover:border-[#F43F5E]/40 text-[#7D9AA6] hover:text-[#FDA4AF] transition-colors"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="mt-1.5 flex items-center justify-between text-[11px] gap-2">
                        {marker ? (
                          <>
                            <span className="flex items-center gap-1.5 font-medium truncate">
                              {marker.isFlashing ? (
                                <span className="text-[#22D3EE]">
                                  Мигание ({(settings.flashDurationMs / 1000).toFixed(2)}с)
                                </span>
                              ) : marker.fovAlpha <= 0.01 ? (
                                <span className="flex items-center gap-1 text-[#94A3B8]">
                                  <Eye className="w-3 h-3 text-[#22D3EE]" />
                                  В FOV — скрыт
                                </span>
                              ) : marker.fovAlpha < 0.99 ? (
                                <span className="flex items-center gap-1 text-[#67E8F9]">
                                  <Eye className="w-3 h-3 text-[#22D3EE]" />
                                  Граница FOV ({Math.round(marker.fovAlpha * 100)}%)
                                </span>
                              ) : (
                                <span className="flex items-center gap-1 text-[#D6CFBE]">
                                  <EyeOff className="w-3 h-3 text-[#14B8A6]" />
                                  {marker.isAnonymousIps
                                    ? `ИПС (${Math.round(marker.decayAlpha * 100)}%)`
                                    : marker.isInSolidWindow
                                      ? `100% (буфер ${formatCountdown(marker.solidRemainingMs)})`
                                      : `Угасание ${Math.round(marker.decayAlpha * 100)}%`}
                                </span>
                              )}
                            </span>
                            <span className="flex items-center gap-1 font-mono text-[#67E8F9] shrink-0">
                              <Clock className="w-3 h-3" />
                              {formatCountdown(marker.remainingMs)}
                            </span>
                          </>
                        ) : (
                          <span className="text-[#607D8B]">
                            {isBeyondReset
                              ? `За пределами ${settings.resetDistance}м (сброшен)`
                              : isBeyondHearing
                                ? `Вне радиуса слышимости (${settings.hearingRadius}м)`
                                : 'Без звука — виден только на камере'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {activeTab === 'settings' && (
          <div className="space-y-5">
            {/* Cardinal Language Selector */}
            <div>
              <label className="block text-xs font-medium text-[#9AB5C1] mb-1.5">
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

            {/* FOV Auto / Manual & Sound Logic */}
            <div className="pt-4 border-t border-[#152836] space-y-3.5">
              <h4 className="text-xs font-semibold text-[#D6CFBE]">
                Режим FOV, звука и плавного угасания
              </h4>

              <div>
                <label className="block text-xs text-[#8CA8B5] mb-1.5">
                  Источник угла обзора (FOV)
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#050A0F] border border-[#172B38]">
                  {(
                    [
                      { id: 'auto', label: 'Авто (из игры)' },
                      { id: 'manual', label: 'Вручную' },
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
              </div>

              {settings.fovMode === 'auto' ? (
                <div className="space-y-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#8CA8B5]">FOV в настройках игры</span>
                    <span className="font-mono text-[#22D3EE]">{effectiveFov}°</span>
                  </div>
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

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#8CA8B5]">Длительность мигания звука</span>
                  <span className="font-mono text-[#22D3EE]">
                    {(settings.flashDurationMs / 1000).toFixed(2)} с
                  </span>
                </div>
                <input
                  type="range"
                  min={300}
                  max={1000}
                  step={50}
                  value={settings.flashDurationMs}
                  onChange={(e) => onUpdateSettings({ flashDurationMs: Number(e.target.value) })}
                  className="w-full sculk-slider"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#8CA8B5]">Дистанция сброса метки</span>
                  <span className="font-mono text-[#F59E0B]">{settings.resetDistance}+ блоков</span>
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

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#8CA8B5]">Радиус слышимости звука</span>
                  <span className="font-mono text-[#14B8A6]">{settings.hearingRadius} блоков</span>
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
                  <span className="text-[#8CA8B5]">Полное исчезновение (таймер)</span>
                  <span className="font-mono text-[#22D3EE]">{settings.retentionMinutes} мин</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={15}
                  step={1}
                  value={settings.retentionMinutes}
                  onChange={(e) => onUpdateSettings({ retentionMinutes: Number(e.target.value) })}
                  className="w-full sculk-slider"
                />
              </div>

              <label className="flex items-center justify-between pt-1 cursor-pointer">
                <span className="text-xs text-[#B5CAD3]">Скрывать метку в области FOV (граница 6°)</span>
                <input
                  type="checkbox"
                  checked={settings.fovOcclusionEnabled}
                  onChange={(e) =>
                    onUpdateSettings({ fovOcclusionEnabled: e.target.checked })
                  }
                  className="accent-[#22D3EE] w-4 h-4 rounded cursor-pointer"
                />
              </label>

              <div className="pt-2 border-t border-[#152836] space-y-2.5">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-xs text-[#B5CAD3]">Стерео-звук скалка при новом сигнале</span>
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
              </div>
            </div>

            {/* 3D Perspective & Visual Settings (Dynamic vs Manual 50-65° Tilt) */}
            <div className="pt-4 border-t border-[#152836] space-y-3.5">
              <h4 className="text-xs font-semibold text-[#D6CFBE]">
                Перспектива и HUD-компоновка
              </h4>

              <div>
                <label className="block text-xs text-[#8CA8B5] mb-1.5">
                  Режим наклона кольца
                </label>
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
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#8CA8B5]">
                    {settings.tiltMode === 'dynamic'
                      ? 'Базовый наклон на горизонте (50°–65°)'
                      : '3D-наклон (50°–65°)'}
                  </span>
                  <span className="font-mono text-[#22D3EE]">
                    {settings.tiltDeg}°
                    {settings.tiltMode === 'dynamic'
                      ? ` → ${effectiveTilt.toFixed(1)}°`
                      : ''}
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
                    Кривая: вверх ≤ -10° → 65° (макс.) · горизонт 0° → {settings.tiltDeg}° · вниз +75° → 30°
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs text-[#8CA8B5] mb-1.5">
                  Качество рендера
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#050A0F] border border-[#172B38]">
                  {(
                    [
                      { id: 'pixel', label: 'Пиксели' },
                      { id: 'standard', label: 'Обычный' },
                      { id: 'ultra', label: 'Ультра' },
                    ] as { id: CompassQualityMode; label: string }[]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onUpdateSettings({ qualityMode: item.id })}
                      className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors ${
                        settings.qualityMode === item.id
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
                  <span className="text-[#8CA8B5]">Масштаб компаса</span>
                  <span className="font-mono text-[#22D3EE]">{settings.scale.toFixed(2)}x</span>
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
                  <div className="text-xs text-[#D6CFBE]">Позиция на HUD</div>
                  <div className="font-mono text-[11px] text-[#7D9AA6]">
                    X {Math.round(settings.hudX * 100)}% · Y {Math.round(settings.hudY * 100)}%
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenHudEditor}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#103242] hover:bg-[#16445A] border border-[#22D3EE]/50 text-xs font-semibold text-[#67E8F9] transition-colors"
                >
                  <Move className="w-3.5 h-3.5" />
                  <span>Редактор HUD</span>
                </button>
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
            </div>
          </div>
        )}

        {activeTab === 'fabric' && (
          <div className="space-y-4 text-xs leading-relaxed text-[#B6CBD4]">
            <div>
              <h3 className="text-sm font-semibold text-[#D6CFBE] mb-1">
                Спецификация для мода Fabric 26.3
              </h3>
              <p className="text-[#82A0AC]">
                Согласованный стек библиотек и правила поведения для реализации в Java:
              </p>
            </div>

            <div className="space-y-3 pt-2 border-t border-[#152836]">
              <div>
                <div className="font-semibold text-[#22D3EE]">
                  1. Fabric Loader + Fabric API (26.3)
                </div>
                <p className="mt-0.5 text-[#9BB4BF]">
                  <span className="font-mono text-[#D6CFBE]">HudLayerRegistrationCallback</span> для рендера 3D-кольца над хотбаром (в центре — плоский 2D-модуль, снаружи — буквы сторон света, голова через <span className="font-mono text-[#D6CFBE]">PlayerSkinDrawer</span>, текст «Ник м» без фона и отдельная стрелка), плюс <span className="font-mono text-[#D6CFBE]">ClientTickEvents</span>.
                </p>
              </div>

              <div>
                <div className="font-semibold text-[#22D3EE]">
                  2. Mixin + Стерео-звук скалк-сенсора (15–20%)
                </div>
                <p className="mt-0.5 text-[#9BB4BF]">
                  Перехват <span className="font-mono text-[#D6CFBE]">ClientPlayNetworkHandler.onPlaySound</span>. Когда цель обнаружена впервые или после окончания буфера: проигрывается <span className="font-mono text-[#D6CFBE]">minecraft:block.sculk_sensor.clicking</span> (15–20% громкости, позиционирован со стороны источника звука с <span className="font-mono text-[#D6CFBE]">AttenuationType.NONE</span>) и маркер мигает 1 раз (0.3–1.0с). Пока активен буфер (1–1.5 мин), повторные звуки лишь продлевают буфер — без повторного мигания и без спама звуком скалка.
                </p>
              </div>

              <div>
                <div className="font-semibold text-[#22D3EE]">
                  3. YetAnotherConfigLib (YACL) + Mod Menu (26.3-Fabric)
                </div>
                <p className="mt-0.5 text-[#9BB4BF]">
                  Выбор звука через <span className="font-mono text-[#D6CFBE]">DropdownStringControllerBuilder</span>, громкость 15–20%, Авто-FOV из <span className="font-mono text-[#D6CFBE]">client.options.getFov()</span> или ручной FOV, наклон 50°–65° и масштаб 1.3x по умолчанию.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
