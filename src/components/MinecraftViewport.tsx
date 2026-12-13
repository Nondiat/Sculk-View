import React, { useEffect, useRef, useState } from 'react';
import type {
  AcousticRipple,
  BotPlayer,
  CompassSettings,
  ComputedMarker,
  PlayerPosition,
} from '../types/compass';
import {
  computeEffectiveTiltDeg,
  computeFocusEffectiveFov,
  formatKeyCodeLabel,
  normalizeAngle360,
} from '../utils/compassMath';
import { HudEditorOverlay } from './HudEditorOverlay';
import { MinecraftScene3D } from './MinecraftScene3D';
import { SculkCompass3D } from './SculkCompass3D';

interface MinecraftViewportProps {
  selfPos: PlayerPosition;
  cameraYaw: number;
  cameraPitch: number;
  onChangeYaw: (nextYaw: number) => void;
  onChangePitch: (nextPitch: number) => void;
  bots: BotPlayer[];
  markers: ComputedMarker[];
  ripples: AcousticRipple[];
  settings: CompassSettings;
  onUpdateSettings: (patch: Partial<CompassSettings>) => void;
  activeSlot: number;
  onSelectSlot: (slot: number) => void;
  botsMoving: boolean;
  focusProgress: number;
  isSuperFocusActive: boolean;
  onHoldSuperFocus: (held: boolean) => void;
  disablePointerLock?: boolean;
  isHudEditorOpen?: boolean;
  onCloseHudEditor?: () => void;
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
  selfPos,
  cameraYaw,
  cameraPitch,
  onChangeYaw,
  onChangePitch,
  bots,
  markers,
  ripples,
  settings,
  onUpdateSettings,
  activeSlot,
  onSelectSlot,
  botsMoving,
  focusProgress,
  isSuperFocusActive,
  onHoldSuperFocus,
  disablePointerLock = false,
  isHudEditorOpen = false,
  onCloseHudEditor,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    startYaw: number;
    startPitch: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    startYaw: cameraYaw,
    startPitch: cameraPitch,
  });

  const yawRef = useRef(cameraYaw);
  yawRef.current = cameraYaw;
  const pitchRef = useRef(cameraPitch);
  pitchRef.current = cameraPitch;

  const [isDragging, setIsDragging] = useState(false);
  const [isPointerLocked, setIsPointerLocked] = useState(false);
  const [thirdPerson, setThirdPerson] = useState(false);

  const effectiveFov = computeFocusEffectiveFov(settings, focusProgress);
  const effectiveTilt = computeEffectiveTiltDeg(settings, cameraPitch);
  const focusKeyLabel = formatKeyCodeLabel(settings.superFocusKey);

  useEffect(() => {
    const handlePointerLockChange = () => {
      const locked = document.pointerLockElement === viewportRef.current;
      setIsPointerLocked(locked);
    };

    const handleLockedMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== viewportRef.current) return;
      const nextYaw = normalizeAngle360(yawRef.current + e.movementX * 0.22);
      const nextPitch = Math.max(-85, Math.min(85, pitchRef.current + e.movementY * 0.22));
      yawRef.current = nextYaw;
      pitchRef.current = nextPitch;
      onChangeYaw(nextYaw);
      onChangePitch(nextPitch);
    };

    document.addEventListener('pointerlockchange', handlePointerLockChange);
    document.addEventListener('mousemove', handleLockedMouseMove);
    return () => {
      document.removeEventListener('pointerlockchange', handlePointerLockChange);
      document.removeEventListener('mousemove', handleLockedMouseMove);
    };
  }, [onChangeYaw, onChangePitch]);

  useEffect(() => {
    if (disablePointerLock && document.pointerLockElement === viewportRef.current) {
      try {
        document.exitPointerLock?.();
      } catch {
        // Ignore
      }
    }
  }, [disablePointerLock]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disablePointerLock) return;
    if (e.target instanceof Element && e.target.closest('button')) return;
    if (document.pointerLockElement === viewportRef.current) return;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic/expired pointer capture errors
    }
    dragStateRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      startYaw: cameraYaw,
      startPitch: cameraPitch,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (document.pointerLockElement === viewportRef.current) return;
    if (!dragStateRef.current.active) return;

    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    if (Math.hypot(dx, dy) > 3) {
      dragStateRef.current.moved = true;
    }

    const nextYaw = normalizeAngle360(dragStateRef.current.startYaw + dx * 0.36);
    const nextPitch = Math.max(-85, Math.min(85, dragStateRef.current.startPitch + dy * 0.32));
    onChangeYaw(nextYaw);
    onChangePitch(nextPitch);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const wasClick = dragStateRef.current.active && !dragStateRef.current.moved;
    dragStateRef.current.active = false;
    setIsDragging(false);

    // If user clicked the 3D scene cleanly (not clicking a HUD button), try native FPS Pointer Lock
    const clickedButton = e.target instanceof Element && Boolean(e.target.closest('button'));
    if (wasClick && !disablePointerLock && !clickedButton) {
      try {
        const lockPromise = viewportRef.current?.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (lockPromise && typeof lockPromise.catch === 'function') {
          lockPromise.catch(() => {
            // Iframe sandbox / interrupted lock fallback: drag-to-look continues working seamlessly
          });
        }
      } catch {
        // Iframe sandbox fallback: drag-to-look continues working seamlessly
      }
    }
  };

  return (
    <div
      ref={viewportRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`relative flex-1 w-full min-h-[560px] rounded-xl border border-[#22D3EE]/15 overflow-hidden select-none bg-[#060D14] ${
        isPointerLocked ? 'cursor-none' : isDragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
    >
      {/* Real-time Three.js 3D Minecraft Deep Dark World */}
      <MinecraftScene3D
        selfPos={selfPos}
        cameraYaw={cameraYaw}
        cameraPitch={cameraPitch}
        thirdPerson={thirdPerson}
        bots={bots}
        markers={markers}
        ripples={ripples}
        settings={settings}
        botsMoving={botsMoving}
        focusProgress={focusProgress}
      />

      {/* Atmospheric Sculk Super-Concentration radial vignette */}
      {focusProgress > 0.005 && (
        <div
          className="absolute inset-0 pointer-events-none z-[5] bg-[radial-gradient(circle_at_50%_50%,transparent_36%,rgba(4,18,26,0.42)_68%,rgba(2,10,16,0.86)_100%)] shadow-[inset_0_0_92px_rgba(20,184,166,0.28)]"
          style={{ opacity: focusProgress }}
        />
      )}

      {/* Top unobtrusive camera hints & F5 / Pitch / Dynamic Tilt telemetry */}
      <div className="absolute top-3.5 left-4 right-4 z-10 flex flex-wrap items-center justify-between gap-2 pointer-events-none text-xs">
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={() => setThirdPerson((v) => !v)}
            className="font-mono text-[11px] text-[#67E8F9] bg-[#05090E]/85 hover:bg-[#0B1924] px-2.5 py-1 rounded border border-[#22D3EE]/25 transition-colors whitespace-nowrap"
          >
            {thirdPerson ? 'Камера: F5 (3-е лицо)' : 'Камера: 1-е лицо'}
          </button>
          {settings.superFocusEnabled && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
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
              title={`Удерживайте или зажмите клавишу ${focusKeyLabel} для режима супер-концентрации`}
              className={`font-mono text-[11px] px-2.5 py-1 rounded border transition-colors whitespace-nowrap select-none ${
                isSuperFocusActive
                  ? 'bg-[#103848] border-[#22D3EE] text-[#E6F1F5] shadow-[0_0_16px_rgba(34,211,238,0.35)]'
                  : 'bg-[#05090E]/85 hover:bg-[#0B1924] border-[#22D3EE]/25 text-[#67E8F9]'
              }`}
            >
              Фокус [{focusKeyLabel}]
            </button>
          )}
          <span className="hidden lg:inline font-mono text-[11px] text-[#88A9B7] bg-[#05090E]/80 px-2.5 py-1 rounded border border-[#22D3EE]/15">
            {isPointerLocked
              ? `FPS-обзор (ESC) · WASD · Удерж. ${focusKeyLabel} фокус · K настройки`
              : `Клик по сцене (или тяните) · WASD · Удерж. ${focusKeyLabel} · K`}
          </span>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] text-[#88A9B7] bg-[#05090E]/80 px-2.5 py-1 rounded border border-[#22D3EE]/15">
          <span>
            XYZ{' '}
            <strong className="text-[#D6CFBE]">
              {Math.round(selfPos.x)}/{Math.round(selfPos.y)}/{Math.round(selfPos.z)}
            </strong>
          </span>
          <span className="text-[#2B4654]">·</span>
          <span>
            Pitch{' '}
            <strong className="text-[#67E8F9]">
              {cameraPitch > 0 ? `+${Math.round(cameraPitch)}` : Math.round(cameraPitch)}°
            </strong>
          </span>
          <span className="text-[#2B4654]">·</span>
          <span>
            Наклон{' '}
            <strong className="text-[#22D3EE]">{effectiveTilt.toFixed(1)}°</strong>{' '}
            ({settings.tiltMode === 'dynamic' ? 'Динам.' : 'Ручн.'})
          </span>
          <span className="text-[#2B4654] hidden md:inline">·</span>
          <span className="hidden md:inline tabular-nums">
            FOV{' '}
            <strong className={focusProgress > 0.05 ? 'text-[#22D3EE]' : 'text-[#D6CFBE]'}>
              {Math.round(effectiveFov)}°
            </strong>
            {focusProgress > 0.05 && (
              <span className="text-[#14B8A6]"> · ×3 ({settings.resetDistance * 3}м)</span>
            )}
          </span>
        </div>
      </div>

      {/* Minecraft Crosshair */}
      {!thirdPerson && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none opacity-80 z-10">
          <div className="relative w-4 h-4">
            <div className="absolute left-1/2 top-0 bottom-0 w-[2px] -translate-x-1/2 bg-[#D6CFBE]/85" />
            <div className="absolute top-1/2 left-0 right-0 h-[2px] -translate-y-1/2 bg-[#D6CFBE]/85" />
          </div>
        </div>
      )}

      {/* Free HUD Compass Layer positioned at normalized (hudX, hudY) */}
      {!isHudEditorOpen && (
        <div
          className="absolute pointer-events-none z-10"
          style={{
            left: `${settings.hudX * 100}%`,
            top: `${settings.hudY * 100}%`,
            transform: 'translate(-50%, -50%)',
          }}
        >
          <SculkCompass3D
            cameraYaw={cameraYaw}
            cameraPitch={cameraPitch}
            markers={markers}
            settings={settings}
            focusProgress={focusProgress}
          />
        </div>
      )}

      {/* Full-Screen Drag-and-Drop HUD Editor Overlay */}
      <HudEditorOverlay
        isOpen={isHudEditorOpen}
        onClose={() => onCloseHudEditor?.()}
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        cameraYaw={cameraYaw}
        cameraPitch={cameraPitch}
        markers={markers}
      />

      {/* Bottom HUD Stack: Vitals + XP + 9-Slot Classic Hotbar */}
      <div className="absolute inset-x-0 bottom-4 flex flex-col items-center pointer-events-none px-3">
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
