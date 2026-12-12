import React, { useEffect, useRef } from 'react';
import type { CompassSettings, ComputedMarker } from '../types/compass';
import {
  computeEffectiveTiltDeg,
  getCardinalPoints,
  getDirectionLabel,
  normalizeAngle360,
} from '../utils/compassMath';
import { PlayerHeadIcon } from './PlayerHeadIcon';

interface SculkCompass3DProps {
  cameraYaw: number;
  cameraPitch: number;
  markers: ComputedMarker[];
  settings: CompassSettings;
}

/** Fixed ~0.24s fade smoothing (within 0.2-0.3s, non-editable) */
const FADE_TRANSITION = 'opacity 240ms cubic-bezier(0.16, 1, 0.3, 1)';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Procedural SDF / vector canvas rendering of the inner Sculk orbital disc
 * (preview prototype for Minecraft DynamicTexture/NativeImage SDF generation).
 */
function renderSculkRingSdfCanvas(
  canvas: HTMLCanvasElement,
  sizeCss: number,
  bgOpacity: number,
  cameraYaw: number,
  hasFlashingMarker: boolean,
) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pxSize = Math.round(sizeCss * dpr);
  if (canvas.width !== pxSize || canvas.height !== pxSize) {
    canvas.width = pxSize;
    canvas.height = pxSize;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const img = ctx.createImageData(pxSize, pxSize);
  const data = img.data;
  const cx = (pxSize - 1) * 0.5;
  const cy = (pxSize - 1) * 0.5;
  const outerR = pxSize * 0.455;
  const innerRimR = outerR - 3.6 * dpr;
  const aa = 1.25 * dpr;

  // 1) Analytical SDF disc + dual cyan/slate bevel + radial Sculk aura
  for (let y = 0; y < pxSize; y++) {
    for (let x = 0; x < pxSize; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);

      // Inside dark obsidian disc mask
      const discMask = 1 - smoothstep(outerR - aa, outerR + aa, dist);
      // Outer cyan glowing border (centered on outerR)
      const rimDist = Math.abs(dist - outerR);
      const cyanRim = 1 - smoothstep(0.6 * dpr, 2.0 * dpr, rimDist);
      // Secondary subtle inner slate ring
      const innerRimDist = Math.abs(dist - innerRimR);
      const innerRim = 1 - smoothstep(0.3 * dpr, 1.3 * dpr, innerRimDist);
      // Exterior soft glow halo
      const halo = dist > outerR - 1 * dpr ? Math.exp(-Math.pow((dist - outerR) / (5.5 * dpr), 2)) * 0.34 : 0;

      const radialFactor = clamp01(dist / outerR);
      const fillAlpha = discMask * bgOpacity * 0.88;

      // Subtle dark slate-cyan radial tint inside circle
      let r = 6 + radialFactor * 7;
      let g = 13 + radialFactor * 18;
      let b = 20 + radialFactor * 24;
      let a = fillAlpha;

      // Inner slate bevel highlight
      if (innerRim > 0.01) {
        const w = innerRim * 0.42;
        r = r * (1 - w) + 20 * w;
        g = g * (1 - w) + 184 * w;
        b = b * (1 - w) + 166 * w;
        a = Math.max(a, w * 0.7);
      }

      // Crisp primary cyan border (#22D3EE)
      if (cyanRim > 0.01) {
        const boost = hasFlashingMarker ? 1.15 : 0.9;
        r = r * (1 - cyanRim) + 34 * cyanRim;
        g = g * (1 - cyanRim) + Math.min(255, 211 * boost) * cyanRim;
        b = b * (1 - cyanRim) + Math.min(255, 238 * boost) * cyanRim;
        a = Math.max(a, cyanRim * 0.92);
      }

      // Soft outer aura glow
      if (halo > 0.005) {
        r = Math.max(r, 20);
        g = Math.max(g, 184);
        b = Math.max(b, 196);
        a = Math.max(a, halo);
      }

      const idx = (y * pxSize + x) * 4;
      data[idx] = Math.round(clamp01(r / 255) * 255);
      data[idx + 1] = Math.round(clamp01(g / 255) * 255);
      data[idx + 2] = Math.round(clamp01(b / 255) * 255);
      data[idx + 3] = Math.round(clamp01(a) * 255);
    }
  }

  ctx.putImageData(img, 0, 0);

  // 2) Vector anti-aliased rotating 15° & 45° tick marks on top of the SDF circle
  ctx.save();
  ctx.translate(cx + 0.5, cy + 0.5);
  ctx.lineCap = 'round';
  for (let deg = 0; deg < 360; deg += 15) {
    const isMajor = deg % 45 === 0;
    const isNorth = deg === 0;
    const relRad = ((deg - cameraYaw - 90) * Math.PI) / 180;
    const rStart = outerR - (isMajor ? 6.8 * dpr : 4.0 * dpr);
    const rEnd = outerR - 1.6 * dpr;

    ctx.beginPath();
    ctx.moveTo(Math.cos(relRad) * rStart, Math.sin(relRad) * rStart);
    ctx.lineTo(Math.cos(relRad) * rEnd, Math.sin(relRad) * rEnd);
    ctx.lineWidth = (isMajor ? 1.5 : 1.0) * dpr;
    ctx.strokeStyle = isNorth
      ? 'rgba(34, 211, 238, 0.95)'
      : isMajor
        ? 'rgba(214, 207, 190, 0.62)'
        : 'rgba(103, 232, 249, 0.25)';
    ctx.stroke();
  }
  ctx.restore();
}

export const SculkCompass3D: React.FC<SculkCompass3DProps> = ({
  cameraYaw,
  cameraPitch,
  markers,
  settings,
}) => {
  const sdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cardinals = getCardinalPoints(settings.locale);
  const roundedYaw = Math.round(normalizeAngle360(cameraYaw)) % 360;
  const headingCardinal = getDirectionLabel(cameraYaw, settings.locale);

  const effectiveTiltDeg = computeEffectiveTiltDeg(settings, cameraPitch);
  const planeSize = 248;
  const center = planeSize / 2;
  const innerCircleDiameter = 104; // Inner SDF canvas bounding box (ring radius ~47.5px)
  const northArrowRadius = 59;     // Dedicated ring solely for the North pointer arrow
  const cardinalRadius = 74;       // All 8 cardinals (including North) sit symmetrically in one circle
  const markerRadius = 104;        // Player markers orbit outside cardinals
  const counterTiltDeg = -Math.min(effectiveTiltDeg * 0.62, 42);
  const hasFlashing = markers.some((m) => m.isFlashing);

  const northRelDeg = -cameraYaw;
  const northRad = ((northRelDeg - 90) * Math.PI) / 180;
  const northArrowX = center + Math.cos(northRad) * northArrowRadius;
  const northArrowY = center + Math.sin(northRad) * northArrowRadius;

  useEffect(() => {
    if (!sdfCanvasRef.current) return;
    renderSculkRingSdfCanvas(
      sdfCanvasRef.current,
      innerCircleDiameter,
      settings.bgOpacity,
      cameraYaw,
      hasFlashing,
    );
  }, [innerCircleDiameter, settings.bgOpacity, cameraYaw, hasFlashing]);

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

        {/* Tilted 3D Coordinate Plane (supports Dynamic Tilt via camera pitch or Manual fixed tilt) */}
        <div
          className="relative flex items-center justify-center"
          style={{
            width: `${planeSize}px`,
            height: `${planeSize}px`,
            transform: `rotateX(${effectiveTiltDeg.toFixed(2)}deg)`,
            transformStyle: 'preserve-3d',
            transition: 'transform 110ms ease-out',
          }}
        >
          {/* Inner Procedural SDF Vector Sculk Ring Circle (INSIDE cardinals and player markers) */}
          <div
            className="relative flex items-center justify-center"
            style={{
              width: `${innerCircleDiameter}px`,
              height: `${innerCircleDiameter}px`,
            }}
          >
            <canvas
              ref={sdfCanvasRef}
              style={{
                width: `${innerCircleDiameter}px`,
                height: `${innerCircleDiameter}px`,
              }}
            />
            <div className="absolute top-[1px] left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-[#22D3EE] shadow-[0_0_8px_#22D3EE]" />
          </div>

          {/* Dedicated Separate Ring for the North Arrow (controlled by settings.northArrowOpacity) */}
          {settings.northArrowOpacity > 0.01 && (
            <>
              <div
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#22D3EE]"
                style={{
                  width: `${northArrowRadius * 2}px`,
                  height: `${northArrowRadius * 2}px`,
                  opacity: settings.northArrowOpacity * 0.16,
                }}
              />
              <div
                className="absolute flex items-center justify-center"
                style={{
                  left: `${northArrowX}px`,
                  top: `${northArrowY}px`,
                  opacity: settings.northArrowOpacity,
                  transform: `translate(-50%, -50%) rotateX(${counterTiltDeg.toFixed(2)}deg)`,
                  transition: 'transform 110ms ease-out, opacity 120ms ease-out',
                }}
              >
                <svg
                  width="10"
                  height="10"
                  viewBox="0 0 10 10"
                  style={{
                    color: '#22D3EE',
                    transform: `rotate(${northRelDeg}deg)`,
                    filter: 'drop-shadow(0 0 4px rgba(34, 211, 238, 0.55))',
                  }}
                >
                  <polygon points="5,1 9,8.5 5,6.5 1,8.5" fill="currentColor" />
                </svg>
              </div>
            </>
          )}

          {/* Cardinal Directions OUTSIDE the North arrow ring (all 8 points on one clean circle) */}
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
                  transform: `translate(-50%, -50%) rotateX(${counterTiltDeg.toFixed(2)}deg)`,
                  transition: 'transform 110ms ease-out',
                }}
              >
                <span
                  className={`font-mono drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] ${
                    point.isNorth
                      ? 'text-[11px] font-bold text-[#22D3EE]'
                      : point.isPrimary
                        ? 'text-[10.5px] font-semibold text-[#D6CFBE]'
                        : 'text-[9px] font-medium text-[#6B8E9B]'
                  }`}
                >
                  {point.label}
                </span>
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
                  transition: `${FADE_TRANSITION}, transform 110ms ease-out`,
                  transform: `translate(-50%, -50%) rotateX(${counterTiltDeg.toFixed(2)}deg)`,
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
