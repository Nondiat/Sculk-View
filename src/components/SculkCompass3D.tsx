import React from 'react';
import type { CompassSettings, ComputedMarker } from '../types/compass';
import { getCardinalPoints, getDirectionLabel, normalizeAngle360 } from '../utils/compassMath';
import { PlayerHeadIcon } from './PlayerHeadIcon';

interface SculkCompass3DProps {
  cameraYaw: number;
  markers: ComputedMarker[];
  settings: CompassSettings;
}

/** Fixed ~0.24s fade smoothing (within 0.2-0.3s, non-editable) */
const FADE_TRANSITION = 'opacity 240ms cubic-bezier(0.16, 1, 0.3, 1)';

export const SculkCompass3D: React.FC<SculkCompass3DProps> = ({
  cameraYaw,
  markers,
  settings,
}) => {
  const cardinals = getCardinalPoints(settings.locale);
  const roundedYaw = Math.round(normalizeAngle360(cameraYaw)) % 360;
  const headingCardinal = getDirectionLabel(cameraYaw, settings.locale);

  const planeSize = 240;
  const center = planeSize / 2;
  const innerCircleDiameter = 104; // Inner circle radius = 52px
  const cardinalRadius = 68;       // Cardinals sit outside the inner circle
  const markerRadius = 100;        // Player markers orbit outside cardinals
  const counterTiltDeg = -Math.min(settings.tiltDeg * 0.62, 40);

  return (
    <div
      className="relative flex flex-col items-center select-none pointer-events-none"
      style={{
        transform: `scale(${settings.scale})`,
        transformOrigin: 'bottom center',
      }}
    >
      <div
        className="relative flex items-center justify-center"
        style={{
          width: `${planeSize}px`,
          height: `${Math.round(planeSize * 0.56)}px`,
          perspective: '580px',
        }}
      >
        {/* 2D Center Module: placed flat in 2D right in the middle of the compass */}
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-30 flex flex-col items-center justify-center text-center pointer-events-none">
          <svg
            width="10"
            height="10"
            viewBox="0 0 10 10"
            className="mb-0.5 text-[#22D3EE]"
          >
            <polygon points="5,1 9,9 5,7 1,9" fill="currentColor" />
          </svg>
          <div className="flex items-center gap-1 font-mono text-[11px] leading-none">
            <span className="text-[#22D3EE] font-bold">{headingCardinal}</span>
            <span className="text-[#3E6373]">·</span>
            <span className="text-[#D6CFBE] font-semibold">
              {String(roundedYaw).padStart(3, '0')}°
            </span>
          </div>
        </div>

        {/* Tilted 3D Coordinate Plane */}
        <div
          className="relative flex items-center justify-center"
          style={{
            width: `${planeSize}px`,
            height: `${planeSize}px`,
            transform: `rotateX(${settings.tiltDeg}deg)`,
            transformStyle: 'preserve-3d',
          }}
        >
          {/* Inner Sculk Ring Circle (INSIDE cardinals and player markers) */}
          <div
            className="relative rounded-full border-[2px] border-[#22D3EE]/40 shadow-[0_0_20px_rgba(20,184,166,0.16),inset_0_0_16px_rgba(34,211,238,0.1)]"
            style={{
              width: `${innerCircleDiameter}px`,
              height: `${innerCircleDiameter}px`,
              backgroundColor: `rgba(6, 13, 20, ${settings.bgOpacity * 0.85})`,
            }}
          >
            <div className="absolute -top-[4px] left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-[#22D3EE] shadow-[0_0_6px_#22D3EE]" />
          </div>

          {/* Cardinal Directions OUTSIDE the inner circle */}
          {cardinals.map((point) => {
            const relDeg = point.deg - cameraYaw;
            const rad = ((relDeg - 90) * Math.PI) / 180;
            const cx = center + Math.cos(rad) * cardinalRadius;
            const cy = center + Math.sin(rad) * cardinalRadius;

            return (
              <div
                key={point.deg}
                className="absolute flex items-center justify-center"
                style={{
                  left: `${cx}px`,
                  top: `${cy}px`,
                  transform: `translate(-50%, -50%) rotateX(${counterTiltDeg}deg)`,
                }}
              >
                {point.isNorth ? (
                  <span className="font-mono text-[11px] font-bold text-[#22D3EE] drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                    ▲{point.label}
                  </span>
                ) : (
                  <span
                    className={`font-mono drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] ${
                      point.isPrimary
                        ? 'text-[10.5px] font-semibold text-[#D6CFBE]'
                        : 'text-[9px] font-medium text-[#6B8E9B]'
                    }`}
                  >
                    {point.label}
                  </span>
                )}
              </div>
            );
          })}

          {/* Player Markers OUTSIDE:
              1) Top: Player head icon
              2) Middle: Plain text only (Nick + distance), NO background
              3) Separate below: Directional arrow */}
          {markers.map((marker) => {
            const rad = ((marker.deltaYaw - 90) * Math.PI) / 180;
            const mx = center + Math.cos(rad) * markerRadius;
            const my = center + Math.sin(rad) * markerRadius;
            const targetOpacity = marker.fovAlpha * marker.decayAlpha;

            return (
              <div
                key={marker.bot.id}
                className="absolute z-20"
                style={{
                  left: `${mx}px`,
                  top: `${my}px`,
                  opacity: targetOpacity,
                  transition: FADE_TRANSITION,
                  transform: `translate(-50%, -50%) rotateX(${counterTiltDeg}deg)`,
                }}
              >
                <div
                  className={`relative flex flex-col items-center whitespace-nowrap ${
                    marker.isFlashing ? 'animate-sculk-ring-flash' : ''
                  }`}
                  style={{ color: marker.bot.color }}
                >
                  {marker.isFlashing && (
                    <span
                      className="absolute left-1/2 top-2 w-7 h-7 rounded-full border-2 animate-acoustic-ripple"
                      style={{ borderColor: marker.bot.color }}
                    />
                  )}

                  {/* 1) Player head icon at top */}
                  <PlayerHeadIcon
                    color={marker.bot.color}
                    hairColor={marker.bot.hairColor}
                    size={14}
                  />

                  {/* 2) Middle: text only (Nick + distance), NO background */}
                  <span className="mt-0.5 font-mono text-[10px] font-semibold text-[#E6F1F5] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] leading-none">
                    {marker.bot.name} {Math.round(marker.distance)}м
                  </span>

                  {/* 3) Separate area below: directional arrow */}
                  <div className="mt-1.5 flex items-center justify-center">
                    <svg
                      width="10"
                      height="10"
                      viewBox="0 0 10 10"
                      style={{
                        color: marker.bot.color,
                        transform: `rotate(${marker.deltaYaw}deg)`,
                      }}
                    >
                      <polygon points="5,1 9,8.5 5,6.5 1,8.5" fill="currentColor" />
                    </svg>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
