import React, { useRef, useState } from 'react';
import type { AcousticRipple, BotPlayer, CompassSettings, ComputedMarker, PlayerPosition } from '../types/compass';
import {
  computeBearingAndDistance,
  computeFocusEffectiveFov,
  getCardinalPoints,
} from '../utils/compassMath';

interface TacticalArenaProps {
  selfPos: PlayerPosition;
  cameraYaw: number;
  bots: BotPlayer[];
  markers: ComputedMarker[];
  ripples: AcousticRipple[];
  settings: CompassSettings;
  simTime: number;
  selectedBotId: string;
  onSelectBot: (botId: string) => void;
  onMoveBot: (botId: string, x: number, z: number) => void;
  onTriggerSound: (botId: string) => void;
  isAddingMode?: boolean;
  onPlaceBot?: (x: number, z: number) => void;
  isSuperFocusActive?: boolean;
  focusProgress?: number;
}

const ARENA_SIZE = 280;

export const TacticalArena: React.FC<TacticalArenaProps> = ({
  selfPos,
  cameraYaw,
  bots,
  markers,
  ripples,
  settings,
  simTime,
  selectedBotId,
  onSelectBot,
  onMoveBot,
  onTriggerSound,
  isAddingMode = false,
  onPlaceBot,
  isSuperFocusActive = false,
  focusProgress = 0,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingBotId, setDraggingBotId] = useState<string | null>(null);

  const hasFarBots = bots.some(
    (b) => Math.hypot(b.x - selfPos.x, b.z - selfPos.z) >= settings.resetDistance - 2,
  );
  const arenaRadiusBlocks = isSuperFocusActive || focusProgress > 0.05 || hasFarBots ? 160 : 72;

  const center = ARENA_SIZE / 2;
  const pxPerBlock = (ARENA_SIZE / 2 - 14) / arenaRadiusBlocks;
  const markerByBot = new Map(markers.map((m) => [m.bot.id, m]));
  const effectiveFov = computeFocusEffectiveFov(settings, focusProgress);
  const activeHearingRadius = settings.hearingRadius * (1 + 2 * focusProgress);
  const activeResetDistance = settings.resetDistance * (1 + 2 * focusProgress);

  const toPx = (x: number, z: number) => ({
    cx: center + x * pxPerBlock,
    cy: center + z * pxPerBlock,
  });

  const selfPx = toPx(selfPos.x, selfPos.z);

  const clientToBlocks = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, z: 0 };
    const rect = svg.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * ARENA_SIZE;
    const py = ((clientY - rect.top) / rect.height) * ARENA_SIZE;
    const rawX = (px - center) / pxPerBlock;
    const rawZ = (py - center) / pxPerBlock;
    const maxCoord = arenaRadiusBlocks - 4;
    return {
      x: Math.max(-maxCoord, Math.min(maxCoord, rawX)),
      z: Math.max(-maxCoord, Math.min(maxCoord, rawZ)),
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingBotId) return;
    const { x, z } = clientToBlocks(e.clientX, e.clientY);
    onMoveBot(draggingBotId, x, z);
  };

  const handlePointerUp = () => {
    setDraggingBotId(null);
  };

  // Build FOV wedge SVG path anchored at observer position
  const fovRad = (effectiveFov * Math.PI) / 180;
  const yawRad = ((cameraYaw - 90) * Math.PI) / 180;
  const coneRadiusPx = arenaRadiusBlocks * pxPerBlock;
  const leftAngle = yawRad - fovRad / 2;
  const rightAngle = yawRad + fovRad / 2;
  const x1 = selfPx.cx + Math.cos(leftAngle) * coneRadiusPx;
  const y1 = selfPx.cy + Math.sin(leftAngle) * coneRadiusPx;
  const x2 = selfPx.cx + Math.cos(rightAngle) * coneRadiusPx;
  const y2 = selfPx.cy + Math.sin(rightAngle) * coneRadiusPx;
  const largeArc = effectiveFov > 180 ? 1 : 0;
  const fovPath = `M ${selfPx.cx} ${selfPx.cy} L ${x1} ${y1} A ${coneRadiusPx} ${coneRadiusPx} 0 ${largeArc} 1 ${x2} ${y2} Z`;

  const cardinals = getCardinalPoints(settings.locale).filter((c) => c.isPrimary);

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isAddingMode || !onPlaceBot) return;
    const { x, z } = clientToBlocks(e.clientX, e.clientY);
    onPlaceBot(x, z);
  };

  return (
    <div className="flex flex-col items-center">
      <div
        className={`relative rounded-lg border bg-[#050A0F] p-2 transition-colors ${
          isAddingMode ? 'border-[#22D3EE]/70 shadow-[0_0_0_1px_rgba(34,211,238,0.25)]' : 'border-[#22D3EE]/20'
        }`}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${ARENA_SIZE} ${ARENA_SIZE}`}
          onPointerDown={handleSvgPointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`w-[260px] h-[260px] sm:w-[276px] sm:h-[276px] touch-none select-none ${
            isAddingMode ? 'cursor-crosshair' : ''
          }`}
        >
          <defs>
            <clipPath id="arena-clip">
              <rect x="8" y="8" width={ARENA_SIZE - 16} height={ARENA_SIZE - 16} rx="6" />
            </clipPath>
          </defs>

          {/* Background crosshairs at world origin */}
          <line x1={center} y1={10} x2={center} y2={ARENA_SIZE - 10} stroke="#132634" strokeWidth="1" />
          <line x1={10} y1={center} x2={ARENA_SIZE - 10} y2={center} stroke="#132634" strokeWidth="1" />

          <g clipPath="url(#arena-clip)">
            {/* Base hearing radius circle */}
            <circle
              cx={selfPx.cx}
              cy={selfPx.cy}
              r={settings.hearingRadius * pxPerBlock}
              fill="none"
              stroke="#14B8A6"
              strokeOpacity={focusProgress > 0.05 ? 0.22 : 0.38}
              strokeDasharray="4 4"
              strokeWidth="1.1"
            />

            {/* Base reset boundary */}
            <circle
              cx={selfPx.cx}
              cy={selfPx.cy}
              r={settings.resetDistance * pxPerBlock}
              fill="none"
              stroke="#F59E0B"
              strokeOpacity={focusProgress > 0.05 ? 0.26 : 0.45}
              strokeDasharray="3 3"
              strokeWidth="1.1"
            />

            {/* Active 3x Super-Concentration rings */}
            {focusProgress > 0.05 && (
              <>
                <circle
                  cx={selfPx.cx}
                  cy={selfPx.cy}
                  r={activeHearingRadius * pxPerBlock}
                  fill="none"
                  stroke="#22D3EE"
                  strokeOpacity={0.55 * focusProgress}
                  strokeDasharray="4 3"
                  strokeWidth="1.3"
                />
                <circle
                  cx={selfPx.cx}
                  cy={selfPx.cy}
                  r={activeResetDistance * pxPerBlock}
                  fill="none"
                  stroke="#67E8F9"
                  strokeOpacity={0.35 * focusProgress}
                  strokeDasharray="2 3"
                  strokeWidth="1.1"
                />
              </>
            )}

            {/* Camera FOV Cone */}
            {settings.fovOcclusionEnabled && (
              <path
                d={fovPath}
                fill={focusProgress > 0.05 ? 'rgba(34, 211, 238, 0.20)' : 'rgba(34, 211, 238, 0.14)'}
                stroke="rgba(34, 211, 238, 0.45)"
                strokeWidth="1"
              />
            )}

            {/* Radius labels */}
            <text
              x={selfPx.cx + 4}
              y={Math.max(18, selfPx.cy - activeHearingRadius * pxPerBlock + 10)}
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
              fill={focusProgress > 0.05 ? '#22D3EE' : '#14B8A6'}
            >
              Слух {Math.round(activeHearingRadius)}м
            </text>
            <text
              x={selfPx.cx + 4}
              y={Math.max(14, selfPx.cy - activeResetDistance * pxPerBlock - 4)}
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
              fill={focusProgress > 0.05 ? '#67E8F9' : '#F59E0B'}
            >
              Сброс {Math.round(activeResetDistance)}м
            </text>
          </g>

          {/* Cardinal labels around arena */}
          {cardinals.map((c) => {
            const rad = ((c.deg - 90) * Math.PI) / 180;
            const lx = center + Math.cos(rad) * (ARENA_SIZE / 2 - 7);
            const ly = center + Math.sin(rad) * (ARENA_SIZE / 2 - 7);
            return (
              <text
                key={c.deg}
                x={lx}
                y={ly}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="10"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
                fill={c.isNorth ? '#22D3EE' : '#6D8B98'}
              >
                {c.label}
              </text>
            );
          })}

          {/* Acoustic Ripples */}
          {ripples.map((r) => {
            const age = simTime - r.createdAt;
            if (age < 0 || age > 950) return null;
            const progress = age / 950;
            const { cx, cy } = toPx(r.x, r.z);
            return (
              <circle
                key={r.id}
                cx={cx}
                cy={cy}
                r={6 + progress * 24}
                fill="none"
                stroke={r.heard ? r.color : '#64748B'}
                strokeOpacity={1 - progress}
                strokeWidth={r.heard ? 2 : 1}
              />
            );
          })}

          {/* Observer at selfPos */}
          <g transform={`translate(${selfPx.cx}, ${selfPx.cy}) rotate(${cameraYaw})`}>
            <polygon
              points="0,-9 6,6 0,3 -6,6"
              fill="#D6CFBE"
              stroke="#05090E"
              strokeWidth="1.2"
            />
          </g>

          {/* Draggable Bots */}
          {bots.map((bot) => {
            const { cx, cy } = toPx(bot.x, bot.z);
            const tracked = markerByBot.get(bot.id);
            const { distance } = computeBearingAndDistance(bot.x, bot.z, selfPos.x, selfPos.z);
            const isSelected = bot.id === selectedBotId;
            const isBeyondBaseReset = distance >= settings.resetDistance;
            const isIpsActive = Boolean(tracked?.isAnonymousIps);

            return (
              <g
                key={bot.id}
                className="cursor-grab active:cursor-grabbing"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  (e.target as Element).closest('svg')?.setPointerCapture(e.pointerId);
                  setDraggingBotId(bot.id);
                  onSelectBot(bot.id);
                }}
                onDoubleClick={() => onTriggerSound(bot.id)}
              >
                {isSelected && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={11}
                    fill="none"
                    stroke="#22D3EE"
                    strokeOpacity="0.6"
                    strokeWidth="1.2"
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={6.5}
                  fill={isIpsActive ? '#0B2430' : bot.color}
                  fillOpacity={isBeyondBaseReset && !isIpsActive ? 0.45 : 1}
                  stroke={isIpsActive ? '#22D3EE' : tracked ? '#FFFFFF' : '#05090E'}
                  strokeWidth={tracked ? 1.8 : 1.5}
                />
                <text
                  x={cx}
                  y={cy - 11}
                  textAnchor="middle"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                  fill={isIpsActive ? '#67E8F9' : isBeyondBaseReset ? '#94A3B8' : '#E2E8F0'}
                >
                  {isIpsActive
                    ? `ИПС (${Math.round(distance)}м)`
                    : `${bot.name.split('_')[0]} (${Math.round(distance)}м)`}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <p className="mt-2 text-[11px] text-[#7D9AA6] text-center leading-relaxed">
        {isAddingMode ? (
          <span className="text-[#67E8F9] font-medium">
            Кликните в любую точку карты, чтобы поставить нового игрока.
          </span>
        ) : (
          `Масштаб карты: ${arenaRadiusBlocks}м. Двойной клик по цели — издать звук.`
        )}
      </p>
    </div>
  );
};

