import React, { useRef, useState } from 'react';
import type { BotPlayer, CompassSettings, ComputedMarker } from '../types/compass';
import {
  computeBearingAndDistance,
  getCardinalPoints,
  getEffectiveFov,
  normalizeAngle360,
  shortestSignedAngle,
} from '../utils/compassMath';
import { PlayerHeadIcon } from './PlayerHeadIcon';
import { SculkCompass3D } from './SculkCompass3D';

interface MinecraftViewportProps {
  cameraYaw: number;
  onChangeYaw: (nextYaw: number) => void;
  bots: BotPlayer[];
  markers: ComputedMarker[];
  settings: CompassSettings;
  activeSlot: number;
  onSelectSlot: (slot: number) => void;
}

const HOTBAR_ITEMS = [
  { name: 'Незеритовый меч', code: 'SW', tint: '#A78BFA' },
  { name: 'Осколок эха', code: 'EC', tint: '#22D3EE' },
  { name: 'Скалк-сенсор', code: 'SC', tint: '#14B8A6' },
  { name: 'Эндер-жемчуг', code: 'EP', tint: '#2DD4BF' },
  { name: 'Золотое яблоко', code: 'GA', tint: '#FBBF24' },
  { name: 'Кирка', code: 'PK', tint: '#38BDF8' },
  { name: 'Факел души', code: 'ST', tint: '#67E8F9' },
  { name: 'Щит', code: 'SH', tint: '#94A3B8' },
  { name: 'Стейк', code: 'FD', tint: '#F87171' },
];

export const MinecraftViewport: React.FC<MinecraftViewportProps> = ({
  cameraYaw,
  onChangeYaw,
  bots,
  markers,
  settings,
  activeSlot,
  onSelectSlot,
}) => {
  const dragStateRef = useRef<{ active: boolean; startX: number; startYaw: number }>({
    active: false,
    startX: 0,
    startYaw: cameraYaw,
  });
  const [isDragging, setIsDragging] = useState(false);
  const [thirdPerson, setThirdPerson] = useState(false);

  const effectiveFov = getEffectiveFov(settings);
  const cardinals = getCardinalPoints(settings.locale).filter((c) => c.isPrimary);
  const markerMap = new Map(markers.map((m) => [m.bot.id, m]));

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startYaw: cameraYaw,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    const dx = e.clientX - dragStateRef.current.startX;
    const nextYaw = normalizeAngle360(dragStateRef.current.startYaw + dx * 0.38);
    onChangeYaw(nextYaw);
  };

  const handlePointerUp = () => {
    dragStateRef.current.active = false;
    setIsDragging(false);
  };

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`relative w-full h-full min-h-[540px] rounded-xl border border-[#22D3EE]/15 overflow-hidden select-none ${
        isDragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
      style={{
        background:
          'radial-gradient(ellipse at 50% 44%, #0E1F2A 0%, #071018 56%, #04070B 100%)',
      }}
    >
      {/* Deep Dark Ambient Glow */}
      <div
        className="absolute inset-x-0 top-0 h-[56%] pointer-events-none opacity-35"
        style={{
          backgroundImage:
            'radial-gradient(circle at 22% 28%, rgba(34,211,238,0.16) 0, transparent 34%), radial-gradient(circle at 78% 22%, rgba(20,184,166,0.14) 0, transparent 38%)',
        }}
      />

      {/* Perspective Deep Dark Floor Grid */}
      <div
        className="absolute inset-x-0 bottom-0 h-[46%] pointer-events-none opacity-45"
        style={{ perspective: '420px' }}
      >
        <div
          className="w-full h-full"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(34,211,238,0.11) 1px, transparent 1px), linear-gradient(to bottom, rgba(34,211,238,0.11) 1px, transparent 1px)',
            backgroundSize: '46px 46px',
            backgroundPosition: `${-cameraYaw * 2.5}px 0px`,
            transform: 'rotateX(62deg)',
            transformOrigin: 'top center',
            maskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.85), transparent 95%)',
          }}
        />
      </div>

      {/* Horizon line */}
      <div className="absolute inset-x-0 top-[54%] h-[1px] bg-gradient-to-r from-transparent via-[#22D3EE]/30 to-transparent pointer-events-none" />

      {/* World Cardinal Pillars */}
      {cardinals.map((point) => {
        const delta = shortestSignedAngle(point.deg, cameraYaw);
        const halfFov = effectiveFov / 2;
        if (Math.abs(delta) > halfFov + 10) return null;
        const xPct = 50 + (delta / halfFov) * 50;

        return (
          <div
            key={point.deg}
            className="absolute top-[54%] -translate-x-1/2 -translate-y-full pb-2 pointer-events-none flex flex-col items-center"
            style={{ left: `${xPct}%` }}
          >
            <span
              className={`font-mono text-xs font-semibold ${
                point.isNorth ? 'text-[#22D3EE]' : 'text-[#6D8B98]'
              }`}
            >
              {point.label}
            </span>
            <div
              className={`w-[1px] h-10 mt-1 ${
                point.isNorth
                  ? 'bg-gradient-to-b from-[#22D3EE]/70 to-transparent'
                  : 'bg-gradient-to-b from-[#6D8B98]/35 to-transparent'
              }`}
            />
          </div>
        );
      })}

      {/* ALL World Players (rendered regardless of whether they emitted a sound!) */}
      {bots.map((bot) => {
        const { bearing, distance } = computeBearingAndDistance(bot.x, bot.z);
        const deltaYaw = shortestSignedAngle(bearing, cameraYaw);
        const halfFov = effectiveFov / 2;
        const trackedMarker = markerMap.get(bot.id);

        // In 1st person, players in front frustum are visible; in F5 3rd-person, camera pulls back so even behind-player bots appear along peripheral ground
        const isWithinCamera = thirdPerson ? true : Math.abs(deltaYaw) <= halfFov + 10;
        if (!isWithinCamera) return null;

        const isBehind = Math.abs(deltaYaw) > halfFov;
        const xPct = thirdPerson && isBehind
          ? 50 + (deltaYaw > 0 ? 1 : -1) * (44 - (180 - Math.abs(deltaYaw)) * 0.12)
          : 50 + (deltaYaw / halfFov) * 50;

        const distScale = Math.max(0.4, Math.min(1.15, 18 / Math.max(6, distance)));
        const verticalDrop = isBehind && thirdPerson ? 66 : 54 - distScale * 2;
        const isInFovOcclusion = settings.fovOcclusionEnabled && Math.abs(deltaYaw) <= halfFov;

        return (
          <div
            key={bot.id}
            className="absolute -translate-x-1/2 -translate-y-full pointer-events-none flex flex-col items-center transition-opacity duration-200"
            style={{
              left: `${xPct}%`,
              top: `${verticalDrop}%`,
              transform: `translate(-50%, -100%) scale(${distScale})`,
              opacity: isBehind && thirdPerson ? 0.72 : 1,
            }}
          >
            <div className="mb-1.5 px-2 py-0.5 rounded bg-[#05090E]/80 border border-[#22D3EE]/20 text-center whitespace-nowrap">
              <div className="font-mono text-[11px] font-semibold" style={{ color: bot.color }}>
                {bot.name} · {Math.round(distance)}м
              </div>
              {trackedMarker ? (
                <div className="text-[9px] text-[#8DAAB6]">
                  {isInFovOcclusion ? 'В FOV — скрыт с компаса' : 'Отслеживается компасом'}
                </div>
              ) : (
                <div className="text-[9px] text-[#647D88]">Игрок в мире (без звука)</div>
              )}
            </div>

            {/* Blocky Minecraft Player Avatar with Pixel Head */}
            <div className="flex flex-col items-center">
              <PlayerHeadIcon color={bot.color} hairColor={bot.hairColor} size={26} />
              <div
                className="w-7 h-9 mt-0.5 rounded-[2px] border border-black/75 opacity-90"
                style={{ backgroundColor: bot.hairColor }}
              />
              <div className="flex gap-0.5 mt-0.5">
                <div className="w-3 h-8 rounded-[2px] bg-[#16232F] border border-black/70" />
                <div className="w-3 h-8 rounded-[2px] bg-[#16232F] border border-black/70" />
              </div>
            </div>
          </div>
        );
      })}

      {/* Self Avatar in F5 3rd-person mode */}
      {thirdPerson && (
        <div className="absolute left-1/2 top-[60%] -translate-x-1/2 -translate-y-full pointer-events-none flex flex-col items-center opacity-85">
          <div className="mb-1 px-1.5 py-0.5 rounded bg-[#05090E]/75 font-mono text-[9px] text-[#22D3EE]">
            Вы (F5)
          </div>
          <PlayerHeadIcon color="#22D3EE" hairColor="#0E7490" size={24} />
          <div className="w-6 h-8 mt-0.5 rounded-[2px] bg-[#0F2936] border border-black/70" />
          <div className="flex gap-0.5 mt-0.5">
            <div className="w-2.5 h-7 rounded-[2px] bg-[#0A1822] border border-black/70" />
            <div className="w-2.5 h-7 rounded-[2px] bg-[#0A1822] border border-black/70" />
          </div>
        </div>
      )}

      {/* Top unobtrusive camera hints & F5 toggle */}
      <div className="absolute top-3.5 left-4 right-4 flex items-center justify-between gap-2 pointer-events-none text-xs">
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={() => setThirdPerson((v) => !v)}
            className="font-mono text-[11px] text-[#67E8F9] bg-[#05090E]/75 hover:bg-[#0B1924] px-2.5 py-1 rounded border border-[#22D3EE]/25 transition-colors"
          >
            {thirdPerson ? 'Камера: F5 (3-е лицо)' : 'Камера: 1-е лицо'}
          </button>
          <span className="hidden sm:inline font-mono text-[11px] text-[#88A9B7] bg-[#05090E]/65 px-2.5 py-1 rounded border border-[#22D3EE]/15">
            Тяните мышью для обзора 360°
          </span>
        </div>
        <div className="font-mono text-[11px] text-[#88A9B7] bg-[#05090E]/65 px-2.5 py-1 rounded border border-[#22D3EE]/15">
          FOV {effectiveFov}° ({settings.fovMode === 'auto' ? 'Авто' : 'Ручн.'}) · Сброс {settings.resetDistance}+ м
        </div>
      </div>

      {/* Minecraft Crosshair */}
      {!thirdPerson && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none opacity-80">
          <div className="relative w-4 h-4">
            <div className="absolute left-1/2 top-0 bottom-0 w-[2px] -translate-x-1/2 bg-[#D6CFBE]/85" />
            <div className="absolute top-1/2 left-0 right-0 h-[2px] -translate-y-1/2 bg-[#D6CFBE]/85" />
          </div>
        </div>
      )}

      {/* Bottom HUD Stack: Simplified 3D Sculk Compass + Vitals + XP + 9-Slot Hotbar */}
      <div className="absolute inset-x-0 bottom-4 flex flex-col items-center pointer-events-none px-3">
        <div style={{ marginBottom: `${settings.offsetY}px` }}>
          <SculkCompass3D
            cameraYaw={cameraYaw}
            markers={markers}
            settings={settings}
          />
        </div>

        {/* Minecraft Vital Bars */}
        <div className="w-full max-w-[432px] flex flex-col gap-1 mb-1">
          <div className="flex items-center justify-between px-0.5">
            <div className="flex items-center gap-[3px]">
              {Array.from({ length: 10 }).map((_, idx) => (
                <svg key={idx} viewBox="0 0 9 9" className="w-3.5 h-3.5 drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]">
                  <path
                    d="M1 2h2v1h1v1h1V3h1V2h2v3H7v1H6v1H5v1H4V7H3V6H2V5H1V2z"
                    fill={idx < 8 ? '#E11D48' : '#334155'}
                    stroke="#05090E"
                    strokeWidth="0.8"
                  />
                </svg>
              ))}
            </div>

            <span className="font-mono text-[11px] font-bold text-[#34D399] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
              24
            </span>

            <div className="flex items-center gap-[3px]">
              {Array.from({ length: 10 }).map((_, idx) => (
                <svg key={idx} viewBox="0 0 9 9" className="w-3.5 h-3.5 drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]">
                  <path
                    d="M2 2h3v2h2v3H5v1H3V6H2V2z"
                    fill={idx < 9 ? '#D97706' : '#334155'}
                    stroke="#05090E"
                    strokeWidth="0.8"
                  />
                </svg>
              ))}
            </div>
          </div>

          <div className="w-full h-[5px] bg-[#060C12] border border-[#1E2E3A] rounded-[2px] overflow-hidden">
            <div className="h-full w-[64%] bg-gradient-to-r from-[#059669] to-[#34D399]" />
          </div>
        </div>

        {/* 9-Slot Classic Hotbar */}
        <div className="pointer-events-auto flex items-center bg-[#060C13]/90 border-2 border-[#1B2F3C] p-1 rounded-[4px] shadow-[0_10px_26px_rgba(0,0,0,0.85)]">
          {HOTBAR_ITEMS.map((item, idx) => {
            const isSelected = activeSlot === idx;
            return (
              <button
                key={item.name}
                type="button"
                title={`${item.name} (клавиша ${idx + 1})`}
                onClick={() => onSelectSlot(idx)}
                className={`relative w-9 h-9 sm:w-11 sm:h-11 flex items-center justify-center border transition-colors ${
                  isSelected
                    ? 'bg-[#102634] border-[#22D3EE] shadow-[inset_0_0_10px_rgba(34,211,238,0.28)] z-10'
                    : 'bg-[#09121B]/90 border-[#162733] hover:bg-[#0D1A26]'
                }`}
              >
                <span
                  className="font-mono text-[11px] font-bold tracking-tight"
                  style={{ color: item.tint }}
                >
                  {item.code}
                </span>
                <span className="absolute bottom-0.5 right-1 font-mono text-[9px] text-[#607D8B]">
                  {idx + 1}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
