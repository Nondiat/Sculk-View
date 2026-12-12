import React, { useRef, useState } from 'react';
import type { AcousticRipple, BotPlayer, CompassSettings, ComputedMarker } from '../types/compass';
import { computeBearingAndDistance, getCardinalPoints, getEffectiveFov } from '../utils/compassMath';

interface TacticalArenaProps {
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
}

const ARENA_SIZE = 280;
const ARENA_RADIUS_BLOCKS = 72; // Map edge = 72 blocks from observer

export const TacticalArena: React.FC<TacticalArenaProps> = ({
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
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingBotId, setDraggingBotId] = useState<string | null>(null);

  const center = ARENA_SIZE / 2;
  const pxPerBlock = (ARENA_SIZE / 2 - 14) / ARENA_RADIUS_BLOCKS;
  const markerByBot = new Map(markers.map((m) => [m.bot.id, m]));
  const effectiveFov = getEffectiveFov(settings);

  const toPx = (x: number, z: number) => ({
    cx: center + x * pxPerBlock,
    cy: center + z * pxPerBlock,
  });

  const clientToBlocks = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, z: 0 };
    const rect = svg.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * ARENA_SIZE;
    const py = ((clientY - rect.top) / rect.height) * ARENA_SIZE;
    const rawX = (px - center) / pxPerBlock;
    const rawZ = (py - center) / pxPerBlock;
    const maxCoord = ARENA_RADIUS_BLOCKS - 2;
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

  // Build FOV wedge SVG path
  const fovRad = (effectiveFov * Math.PI) / 180;
  const yawRad = ((cameraYaw - 90) * Math.PI) / 180;
  const coneRadiusPx = ARENA_RADIUS_BLOCKS * pxPerBlock;
  const leftAngle = yawRad - fovRad / 2;
  const rightAngle = yawRad + fovRad / 2;
  const x1 = center + Math.cos(leftAngle) * coneRadiusPx;
  const y1 = center + Math.sin(leftAngle) * coneRadiusPx;
  const x2 = center + Math.cos(rightAngle) * coneRadiusPx;
  const y2 = center + Math.sin(rightAngle) * coneRadiusPx;
  const largeArc = effectiveFov > 180 ? 1 : 0;
  const fovPath = `M ${center} ${center} L ${x1} ${y1} A ${coneRadiusPx} ${coneRadiusPx} 0 ${largeArc} 1 ${x2} ${y2} Z`;

  const cardinals = getCardinalPoints(settings.locale).filter((c) => c.isPrimary);

  return (
    <div className="flex flex-col items-center">
      <div className="relative rounded-lg border border-[#22D3EE]/20 bg-[#050A0F] p-2">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${ARENA_SIZE} ${ARENA_SIZE}`}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-[260px] h-[260px] sm:w-[276px] sm:h-[276px] touch-none select-none"
        >
          {/* Background crosshairs */}
          <line x1={center} y1={10} x2={center} y2={ARENA_SIZE - 10} stroke="#132634" strokeWidth="1" />
          <line x1={10} y1={center} x2={ARENA_SIZE - 10} y2={center} stroke="#132634" strokeWidth="1" />

          {/* Hearing radius circle */}
          <circle
            cx={center}
            cy={center}
            r={settings.hearingRadius * pxPerBlock}
            fill="none"
            stroke="#14B8A6"
            strokeOpacity="0.38"
            strokeDasharray="4 4"
            strokeWidth="1.2"
          />

          {/* 50+ blocks reset boundary */}
          <circle
            cx={center}
            cy={center}
            r={settings.resetDistance * pxPerBlock}
            fill="none"
            stroke="#F59E0B"
            strokeOpacity="0.45"
            strokeDasharray="3 3"
            strokeWidth="1.2"
          />

          {/* Camera FOV Cone */}
          {settings.fovOcclusionEnabled && (
            <path d={fovPath} fill="rgba(34, 211, 238, 0.14)" stroke="rgba(34, 211, 238, 0.4)" strokeWidth="1" />
          )}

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

          {/* Radius labels */}
          <text
            x={center + 4}
            y={center - settings.hearingRadius * pxPerBlock + 10}
            fontSize="8.5"
            fontFamily="JetBrains Mono, monospace"
            fill="#14B8A6"
          >
            Слух {settings.hearingRadius}м
          </text>
          <text
            x={center + 4}
            y={center - settings.resetDistance * pxPerBlock - 4}
            fontSize="8.5"
            fontFamily="JetBrains Mono, monospace"
            fill="#F59E0B"
          >
            Сброс {settings.resetDistance}м
          </text>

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

          {/* Observer at Center */}
          <g transform={`translate(${center}, ${center}) rotate(${cameraYaw})`}>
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
            const { distance } = computeBearingAndDistance(bot.x, bot.z);
            const isSelected = bot.id === selectedBotId;
            const isOutOfReset = distance >= settings.resetDistance;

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
                  fill={bot.color}
                  fillOpacity={isOutOfReset ? 0.45 : 1}
                  stroke={tracked ? '#FFFFFF' : '#05090E'}
                  strokeWidth={tracked ? 1.8 : 1.5}
                />
                <text
                  x={cx}
                  y={cy - 11}
                  textAnchor="middle"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                  fill={isOutOfReset ? '#94A3B8' : '#E2E8F0'}
                >
                  {bot.name.split('_')[0]} ({Math.round(distance)}м)
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <p className="mt-2 text-[11px] text-[#7D9AA6] text-center leading-relaxed">
        Перетаскивайте игроков мышью. Двойной клик по игроку — издать звук.
      </p>
    </div>
  );
};
