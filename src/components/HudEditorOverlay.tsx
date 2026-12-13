import React, { useRef, useState } from 'react';
import { Check, Crosshair, Move } from 'lucide-react';
import type { CompassSettings, ComputedMarker } from '../types/compass';
import { DEFAULT_HUD_X, DEFAULT_HUD_Y } from '../utils/compassMath';
import { SculkCompass3D } from './SculkCompass3D';

interface HudEditorOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  settings: CompassSettings;
  onUpdateSettings: (patch: Partial<CompassSettings>) => void;
  cameraYaw: number;
  cameraPitch: number;
  markers: ComputedMarker[];
}

const SNAP_TOLERANCE_PX = 8;

export const HudEditorOverlay: React.FC<HudEditorOverlayProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  cameraYaw,
  cameraPitch,
  markers,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    grabOffsetX: number;
    grabOffsetY: number;
  }>({
    active: false,
    grabOffsetX: 0,
    grabOffsetY: 0,
  });

  const [isDragging, setIsDragging] = useState(false);
  const [snapX, setSnapX] = useState(false);
  const [snapCenterY, setSnapCenterY] = useState(false);
  const [snapDefaultY, setSnapDefaultY] = useState(false);

  if (!isOpen) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target instanceof Element && e.target.closest('button')) return;
    const container = containerRef.current;
    if (!container) return;

    const rect = container.getBoundingClientRect();
    const curPxX = rect.left + rect.width * settings.hudX;
    const curPxY = rect.top + rect.height * settings.hudY;
    const dist = Math.hypot(e.clientX - curPxX, e.clientY - curPxY);

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture error
    }
    dragRef.current = {
      active: true,
      grabOffsetX: dist <= 130 * settings.scale ? curPxX - e.clientX : 0,
      grabOffsetY: dist <= 130 * settings.scale ? curPxY - e.clientY : 0,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const container = containerRef.current;
    if (!container) return;

    const rect = container.getBoundingClientRect();
    let localX = e.clientX - rect.left + dragRef.current.grabOffsetX;
    let localY = e.clientY - rect.top + dragRef.current.grabOffsetY;

    const centerLineX = rect.width * DEFAULT_HUD_X;
    const centerLineY = rect.height * 0.5;
    const defaultHotbarY = rect.height * DEFAULT_HUD_Y;

    const didSnapX = Math.abs(localX - centerLineX) <= SNAP_TOLERANCE_PX;
    if (didSnapX) {
      localX = centerLineX;
    }

    let didSnapCenterY = false;
    let didSnapDefaultY = false;
    if (Math.abs(localY - centerLineY) <= SNAP_TOLERANCE_PX) {
      localY = centerLineY;
      didSnapCenterY = true;
    } else if (Math.abs(localY - defaultHotbarY) <= SNAP_TOLERANCE_PX) {
      localY = defaultHotbarY;
      didSnapDefaultY = true;
    }

    setSnapX(didSnapX);
    setSnapCenterY(didSnapCenterY);
    setSnapDefaultY(didSnapDefaultY);

    const nextHudX = Math.max(0.06, Math.min(0.94, localX / rect.width));
    const nextHudY = Math.max(0.10, Math.min(0.90, localY / rect.height));
    onUpdateSettings({
      hudX: Math.round(nextHudX * 1000) / 1000,
      hudY: Math.round(nextHudY * 1000) / 1000,
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
    setIsDragging(false);
    setSnapX(false);
    setSnapCenterY(false);
    setSnapDefaultY(false);
  };

  const xPct = Math.round(settings.hudX * 100);
  const yPct = Math.round(settings.hudY * 100);

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`absolute inset-0 z-30 select-none bg-[#02060B]/35 ${
        isDragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
    >
      {/* Magnetic Snap Alignment Guides */}
      <div
        className={`absolute top-0 bottom-0 w-px pointer-events-none transition-opacity ${
          snapX ? 'bg-[#22D3EE] opacity-90 shadow-[0_0_8px_#22D3EE]' : 'bg-[#22D3EE]/20 opacity-70'
        }`}
        style={{ left: `${DEFAULT_HUD_X * 100}%` }}
      />
      <div
        className={`absolute left-0 right-0 h-px pointer-events-none transition-opacity ${
          snapCenterY ? 'bg-[#22D3EE] opacity-90 shadow-[0_0_8px_#22D3EE]' : 'bg-[#22D3EE]/15 opacity-70'
        }`}
        style={{ top: '50%' }}
      />
      <div
        className={`absolute left-0 right-0 h-px pointer-events-none transition-opacity ${
          snapDefaultY ? 'bg-[#14B8A6] opacity-90 shadow-[0_0_8px_#14B8A6]' : 'bg-[#14B8A6]/20 opacity-70'
        }`}
        style={{ top: `${DEFAULT_HUD_Y * 100}%` }}
      />

      {/* Compact Top Floating Toolbar */}
      <div className="absolute top-3.5 left-1/2 -translate-x-1/2 flex flex-wrap items-center gap-3 px-4 py-2 rounded-xl bg-[#050B11]/95 border border-[#22D3EE]/40 shadow-[0_14px_40px_rgba(0,0,0,0.85)]">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#E6F1F5]">
          <Move className="w-3.5 h-3.5 text-[#22D3EE]" />
          <span>Редактор HUD</span>
          <span className="hidden sm:inline text-[11px] font-normal text-[#8CA8B5]">
            · перетащите компас мышкой
          </span>
        </div>

        <span
          className={`font-mono text-[11px] px-2 py-0.5 rounded border tabular-nums ${
            snapX || snapCenterY || snapDefaultY
              ? 'bg-[#0F2F3C] border-[#22D3EE]/60 text-[#67E8F9]'
              : 'bg-[#08131D] border-[#1A3140] text-[#D6CFBE]'
          }`}
        >
          X {xPct}% · Y {yPct}%
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onUpdateSettings({ hudX: DEFAULT_HUD_X, hudY: DEFAULT_HUD_Y })}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0A1A25] hover:bg-[#112A3B] border border-[#22D3EE]/25 text-xs font-medium text-[#9BD5E0] transition-colors"
          >
            <Crosshair className="w-3 h-3 text-[#22D3EE]" />
            <span>В центр</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1 px-3 py-1 rounded-lg bg-[#103242] hover:bg-[#16445A] border border-[#22D3EE]/50 text-xs font-semibold text-[#67E8F9] transition-colors"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Готово</span>
          </button>
        </div>
      </div>

      {/* Live Draggable Compass Highlight Anchor */}
      <div
        className="absolute pointer-events-none"
        style={{
          left: `${settings.hudX * 100}%`,
          top: `${settings.hudY * 100}%`,
          transform: 'translate(-50%, -50%)',
        }}
      >
        <div
          className={`relative rounded-2xl border border-dashed p-2 transition-colors ${
            isDragging
              ? 'border-[#67E8F9]/80 bg-[#22D3EE]/[0.06]'
              : 'border-[#22D3EE]/45 bg-[#05090E]/20'
          }`}
        >
          <SculkCompass3D
            cameraYaw={cameraYaw}
            cameraPitch={cameraPitch}
            markers={markers}
            settings={settings}
          />
        </div>
      </div>
    </div>
  );
};
