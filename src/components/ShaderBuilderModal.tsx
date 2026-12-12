import React, { useEffect, useRef, useState } from 'react';
import { Check, Download, Eye, Palette, RotateCcw, Sparkles, X } from 'lucide-react';
import {
  buildCustomShaderZip,
  DEFAULT_SHADER_CONFIG,
  parseHexColor,
  rgbToHex,
  type ShaderPackConfig,
} from '../utils/shaderPackBuilder';

interface ShaderBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const HEX_PRESETS = [
  { label: 'Скалк', hex: '#22D3EE' },
  { label: 'Неон', hex: '#00FF88' },
  { label: 'Алый', hex: '#F43F5E' },
  { label: 'Эхо-фиол', hex: '#A78BFA' },
  { label: 'Янтарь', hex: '#F59E0B' },
  { label: 'Белый', hex: '#FFFFFF' },
];

export const ShaderBuilderModal: React.FC<ShaderBuilderModalProps> = ({ isOpen, onClose }) => {
  const [cfg, setCfg] = useState<ShaderPackConfig>(DEFAULT_SHADER_CONFIG);
  const [hexInput, setHexInput] = useState<string>(DEFAULT_SHADER_CONFIG.hex);
  const [hexError, setHexError] = useState<string | null>(null);
  const [downloadedName, setDownloadedName] = useState<string | null>(null);
  const [previewSneakActive, setPreviewSneakActive] = useState<boolean>(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const applyHexString = (raw: string) => {
    setHexInput(raw);
    const parsed = parseHexColor(raw);
    if (parsed) {
      setHexError(null);
      setCfg((prev) => ({
        ...prev,
        hex: parsed.hex,
        r: parsed.r,
        g: parsed.g,
        b: parsed.b,
      }));
    } else if (raw.trim().length > 0) {
      setHexError('Формат: #RRGGBB или 0xRRGGBB');
    }
  };

  const updateRgb = (channel: 'r' | 'g' | 'b', val: number) => {
    setCfg((prev) => {
      const next = { ...prev, [channel]: Math.max(0, Math.min(255, Math.round(val))) };
      const nextHex = rgbToHex(next.r, next.g, next.b);
      setHexInput(nextHex);
      setHexError(null);
      return { ...next, hex: nextHex };
    });
  };

  const handleDownloadCustomZip = () => {
    const { blob, filename } = buildCustomShaderZip(cfg);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setDownloadedName(filename);
    setTimeout(() => setDownloadedName(null), 3500);
  };

  // Live Sculk-Mode preview: blocks + texture details + Shift open-space focus + mob trail + water/lava halos
  useEffect(() => {
    if (!isOpen) return;
    let rafId = 0;

    const render = (now: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          const t = now * 0.001;

          ctx.fillStyle = '#000000';
          ctx.fillRect(0, 0, w, h);

          const focusBoost = previewSneakActive && cfg.sneakFocusEnabled ? cfg.sneakRangeBoost : 1.0;
          const fStart = cfg.fogStart * (previewSneakActive && cfg.sneakFocusEnabled ? 1.25 : 1.0);
          const fEnd = Math.max(cfg.fogEnd * focusBoost, fStart + 2);

          // Sample blocks at near, mid, and far distances
          const blocks = [
            { dist: 10, cx: w * 0.28, cy: h * 0.58, bw: 86, bh: 82 },
            { dist: 26, cx: w * 0.52, cy: h * 0.53, bw: 70, bh: 112 },
            { dist: 50, cx: w * 0.74, cy: h * 0.46, bw: 52, bh: 84 },
            { dist: 82, cx: w * 0.40, cy: h * 0.41, bw: 36, bh: 54 },
            { dist: 120, cx: w * 0.63, cy: h * 0.38, bw: 26, bh: 40 },
          ].sort((a, b) => b.dist - a.dist);

          for (const blk of blocks) {
            let edgeAlpha = 1;
            let hazeAlpha = 0;

            if (cfg.fogEnabled) {
              const u = Math.max(0, Math.min(1, (blk.dist - fStart) / (fEnd - fStart)));
              const smooth = u * u * (3 - 2 * u);
              edgeAlpha = 1 - smooth;

              const nearRamp = Math.max(0, Math.min(1, (blk.dist - 2) / Math.max(fStart + 6, 8)));
              const farDissolve = Math.pow(Math.max(1 - u, 0), 1.35);
              const expBand = (1 - Math.exp(-Math.max(blk.dist - fStart * 0.4, 0) * 0.032)) * nearRamp * farDissolve;
              const smokeWave =
                0.5 +
                0.5 *
                  Math.sin(blk.cx * 0.03 + t * 0.9 + blk.dist * 0.15) *
                  Math.cos(blk.cy * 0.04 - t * 0.6);
              const smokeMod = 1 + (cfg.fogSmoke / 100) * (smokeWave * 0.9 - 0.35);
              hazeAlpha = Math.max(0, Math.min(0.42, expBand * (cfg.fogHaze * 0.0045) * smokeMod));
            }

            const x = blk.cx - blk.bw * 0.5;
            const y = blk.cy - blk.bh * 0.5;
            const top = blk.bh * 0.22;

            ctx.fillStyle = '#000000';
            ctx.fillRect(x, y, blk.bw, blk.bh);

            if (hazeAlpha > 0.002) {
              ctx.fillStyle = `rgba(${cfg.r}, ${cfg.g}, ${cfg.b}, ${hazeAlpha.toFixed(3)})`;
              ctx.beginPath();
              ctx.moveTo(x, y);
              ctx.lineTo(x + blk.bw * 0.5, y - top);
              ctx.lineTo(x + blk.bw, y);
              ctx.lineTo(x + blk.bw, y + blk.bh);
              ctx.lineTo(x, y + blk.bh);
              ctx.closePath();
              ctx.fill();
            }

            if (edgeAlpha > 0.01) {
              ctx.strokeStyle = `rgba(${cfg.r}, ${cfg.g}, ${cfg.b}, ${edgeAlpha.toFixed(3)})`;
              ctx.lineWidth = Math.max(0.8, cfg.thickness * 1.15);
              ctx.lineJoin = 'round';

              ctx.beginPath();
              ctx.rect(x, y, blk.bw, blk.bh);
              ctx.moveTo(x, y);
              ctx.lineTo(x + blk.bw * 0.5, y - top);
              ctx.lineTo(x + blk.bw, y);
              ctx.moveTo(x + blk.bw * 0.5, y - top);
              ctx.lineTo(x + blk.bw * 0.5, y + top * 0.4);
              ctx.stroke();

              const texRangeScaled = cfg.textureRange * (previewSneakActive && cfg.sneakFocusEnabled ? 1.35 : 1.0);
              if (cfg.textureOutline && blk.dist < texRangeScaled && cfg.textureStrength > 0) {
                const texFade =
                  1 - Math.max(0, Math.min(1, (blk.dist - texRangeScaled * 0.35) / Math.max(texRangeScaled * 0.65, 1)));
                const texAlpha = edgeAlpha * (cfg.textureStrength / 100) * texFade * 0.85;
                if (texAlpha > 0.02) {
                  ctx.strokeStyle = `rgba(${cfg.r}, ${cfg.g}, ${cfg.b}, ${texAlpha.toFixed(3)})`;
                  ctx.lineWidth = Math.max(0.7, cfg.thickness * 0.85);
                  ctx.beginPath();
                  if (blk.dist < 16) {
                    const lidY = y + blk.bh * 0.34;
                    ctx.moveTo(x + 4, lidY);
                    ctx.lineTo(x + blk.bw - 4, lidY);
                    ctx.rect(x + blk.bw * 0.42, lidY - 6, blk.bw * 0.16, 14);
                    ctx.rect(x + 8, y + 8, blk.bw - 16, blk.bh - 16);
                  } else if (blk.dist < 32) {
                    ctx.rect(x + blk.bw * 0.2, y + blk.bh * 0.22, 10, 8);
                    ctx.rect(x + blk.bw * 0.58, y + blk.bh * 0.44, 12, 10);
                    ctx.rect(x + blk.bw * 0.28, y + blk.bh * 0.68, 9, 8);
                  } else {
                    ctx.moveTo(x + 3, y + blk.bh * 0.33);
                    ctx.lineTo(x + blk.bw - 3, y + blk.bh * 0.33);
                    ctx.moveTo(x + 3, y + blk.bh * 0.66);
                    ctx.lineTo(x + blk.bw - 3, y + blk.bh * 0.66);
                    ctx.moveTo(x + blk.bw * 0.5, y + 3);
                    ctx.lineTo(x + blk.bw * 0.5, y + blk.bh * 0.33);
                  }
                  ctx.stroke();
                }
              }
            }
          }

          // Moving Mob crisp outline silhouette
          const mobPhase = t * 1.15;
          const mobX = w * 0.50 + Math.sin(mobPhase) * 95;
          const mobY = h * 0.68;

          ctx.fillStyle = '#000000';
          ctx.fillRect(mobX - 8, mobY - 28, 16, 28);
          ctx.strokeStyle = `rgba(${cfg.r}, ${cfg.g}, ${cfg.b}, 0.95)`;
          ctx.lineWidth = Math.max(1, cfg.thickness * 1.1);
          ctx.strokeRect(mobX - 8, mobY - 28, 16, 28);
          ctx.strokeRect(mobX - 6, mobY - 39, 12, 11);

          // Shift Focus Vignette overlay
          if (previewSneakActive && cfg.sneakFocusEnabled && cfg.sneakVignette > 0) {
            const vigAlpha = (cfg.sneakVignette / 100) * 0.42;
            const vigGrad = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.24, w * 0.5, h * 0.5, w * 0.65);
            vigGrad.addColorStop(0, 'rgba(0,0,0,0)');
            vigGrad.addColorStop(1, `rgba(${Math.round(cfg.r * 0.25)}, ${Math.round(cfg.g * 0.25)}, ${Math.round(cfg.b * 0.25)}, ${vigAlpha.toFixed(3)})`);
            ctx.fillStyle = vigGrad;
            ctx.fillRect(0, 0, w, h);
          }
        }
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, cfg, previewSneakActive]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[1060px] max-h-[92vh] flex flex-col bg-[#07111A] border border-[#22D3EE]/35 rounded-2xl shadow-[0_24px_90px_rgba(0,0,0,0.9)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#22D3EE]/15 bg-[#050C13]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-[#0E2B38] border border-[#22D3EE]/35 flex items-center justify-center">
              <Palette className="w-4 h-4 text-[#22D3EE]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#E6F1F5] leading-tight">
                Сборка шейдера Sculk Echo (.zip для Iris 26.3)
              </h2>
              <p className="text-[11px] text-[#7A98A6]">
                HEX-цвет, скалк-фокус на Shift, туман/дымка и единичные слайдеры по категориям
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCfg(DEFAULT_SHADER_CONFIG);
                setHexInput(DEFAULT_SHADER_CONFIG.hex);
                setHexError(null);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0A1824] hover:bg-[#112536] border border-[#1E3A4A] text-[11px] text-[#9AB5C1] hover:text-[#E6F1F5] transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Сброс</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-[#0A1824] hover:bg-[#13293A] border border-[#1E3A4A] text-[#9AB5C1] hover:text-white transition-colors shrink-0"
              title="Закрыть (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body: Left = Settings, Right = Live Preview & Download */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[440px_1fr] divide-y lg:divide-y-0 lg:divide-x divide-[#22D3EE]/15 overflow-hidden">
          {/* LEFT: Controls */}
          <div className="overflow-y-auto p-4 sm:p-5 space-y-5 bg-[#060E16]">
            {/* HEX Input + Color Picker */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#67E8F9]">Цвет обводки (HEX)</span>
                <span className="text-[11px] font-mono tabular-nums text-[#7E9BA8]">
                  RGB({cfg.r}, {cfg.g}, {cfg.b})
                </span>
              </div>

              <div className="flex items-center gap-2">
                <label className="relative w-10 h-10 rounded-lg border border-[#22D3EE]/35 overflow-hidden cursor-pointer shrink-0">
                  <input
                    type="color"
                    value={cfg.hex}
                    onChange={(e) => applyHexString(e.target.value)}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                  <span className="block w-full h-full" style={{ backgroundColor: cfg.hex }} />
                </label>

                <input
                  type="text"
                  value={hexInput}
                  onChange={(e) => applyHexString(e.target.value)}
                  placeholder="#22D3EE или 0x22D3EE"
                  spellCheck={false}
                  className="flex-1 px-3 py-2 rounded-lg bg-[#091520] border border-[#1F3A4B] focus:border-[#22D3EE] focus:outline-none text-sm font-mono tabular-nums text-[#E6F1F5]"
                />
              </div>
              {hexError && <p className="text-[11px] text-rose-400">{hexError}</p>}

              <div className="flex flex-wrap gap-1.5">
                {HEX_PRESETS.map((p) => (
                  <button
                    key={p.hex}
                    type="button"
                    onClick={() => applyHexString(p.hex)}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                      cfg.hex.toUpperCase() === p.hex
                        ? 'bg-[#102E3D] border-[#22D3EE]/60 text-white'
                        : 'bg-[#091520] border-[#193242] text-[#9BB7C3] hover:text-white'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: p.hex }} />
                    <span>{p.label}</span>
                  </button>
                ))}
              </div>

              <div className="space-y-2 pt-1">
                {(['r', 'g', 'b'] as const).map((ch) => (
                  <label key={ch} className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-[#9AB5C1]">
                      <span>{ch === 'r' ? 'Красный (R)' : ch === 'g' ? 'Зелёный (G)' : 'Синий (B)'}</span>
                      <span className="font-mono tabular-nums text-[#E6F1F5]">{cfg[ch]}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={255}
                      step={1}
                      value={cfg[ch]}
                      onChange={(e) => updateRgb(ch, Number(e.target.value))}
                      className="w-full accent-[#22D3EE] cursor-pointer"
                    />
                  </label>
                ))}
              </div>
            </section>

            {/* Shift Open-Space Focus */}
            <section className="space-y-2.5 pt-3 border-t border-[#152B3A]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#67E8F9]">Скалк-фокус на Shift</span>
                <button
                  type="button"
                  onClick={() => setCfg((p) => ({ ...p, sneakFocusEnabled: !p.sneakFocusEnabled }))}
                  className={`px-2.5 py-0.5 rounded text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                    cfg.sneakFocusEnabled
                      ? 'bg-[#103242] border-[#22D3EE]/50 text-[#67E8F9]'
                      : 'bg-[#091520] border-[#1A3344] text-[#7A98A6]'
                  }`}
                >
                  {cfg.sneakFocusEnabled ? 'Вкл' : 'Выкл'}
                </button>
              </div>
              {cfg.sneakFocusEnabled && (
                <div className="space-y-2">
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-[#9AB5C1]">
                      <span>Усиление дальности на открытом месте</span>
                      <span className="font-mono tabular-nums text-[#E6F1F5]">{cfg.sneakRangeBoost.toFixed(1)}x</span>
                    </div>
                    <input
                      type="range"
                      min={1.1}
                      max={2.5}
                      step={0.1}
                      value={cfg.sneakRangeBoost}
                      onChange={(e) => setCfg((p) => ({ ...p, sneakRangeBoost: Number(e.target.value) }))}
                      className="w-full accent-[#22D3EE] cursor-pointer"
                    />
                  </label>
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-[#9AB5C1]">
                      <span>Виньетка концентрации</span>
                      <span className="font-mono tabular-nums text-[#E6F1F5]">{cfg.sneakVignette}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={cfg.sneakVignette}
                      onChange={(e) => setCfg((p) => ({ ...p, sneakVignette: Number(e.target.value) }))}
                      className="w-full accent-[#22D3EE] cursor-pointer"
                    />
                  </label>
                </div>
              )}
            </section>

            {/* Outline thickness & sensitivity */}
            <section className="space-y-2.5 pt-3 border-t border-[#152B3A]">
              <span className="block text-xs font-semibold text-[#67E8F9]">Контур обводки</span>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-[#9AB5C1]">
                  <span>Толщина линий</span>
                  <span className="font-mono tabular-nums text-[#E6F1F5]">{cfg.thickness.toFixed(1)} px</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={3.0}
                  step={0.1}
                  value={cfg.thickness}
                  onChange={(e) => setCfg((p) => ({ ...p, thickness: Number(e.target.value) }))}
                  className="w-full accent-[#22D3EE] cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-[#9AB5C1]">
                  <span>Чёткость глубины</span>
                  <span className="font-mono tabular-nums text-[#E6F1F5]">{cfg.depthSensitivity.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={4.0}
                  step={0.1}
                  value={cfg.depthSensitivity}
                  onChange={(e) => setCfg((p) => ({ ...p, depthSensitivity: Number(e.target.value) }))}
                  className="w-full accent-[#22D3EE] cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-[#9AB5C1]">
                  <span>Чёткость граней</span>
                  <span className="font-mono tabular-nums text-[#E6F1F5]">{cfg.normalSensitivity.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1.5}
                  step={0.05}
                  value={cfg.normalSensitivity}
                  onChange={(e) => setCfg((p) => ({ ...p, normalSensitivity: Number(e.target.value) }))}
                  className="w-full accent-[#22D3EE] cursor-pointer"
                />
              </label>
            </section>

            {/* Texture Detail Outlines */}
            <section className="space-y-2.5 pt-3 border-t border-[#152B3A]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#67E8F9]">Текстурная обводка деталей</span>
                <button
                  type="button"
                  onClick={() => setCfg((p) => ({ ...p, textureOutline: !p.textureOutline }))}
                  className={`px-2.5 py-0.5 rounded text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                    cfg.textureOutline
                      ? 'bg-[#103242] border-[#22D3EE]/50 text-[#67E8F9]'
                      : 'bg-[#091520] border-[#1A3344] text-[#7A98A6]'
                  }`}
                >
                  {cfg.textureOutline ? 'Вкл' : 'Выкл'}
                </button>
              </div>

              {cfg.textureOutline && (
                <div className="space-y-2">
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-[#9AB5C1]">
                      <span>Яркость деталей текстур</span>
                      <span className="font-mono tabular-nums text-[#E6F1F5]">{cfg.textureStrength}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={cfg.textureStrength}
                      onChange={(e) => setCfg((p) => ({ ...p, textureStrength: Number(e.target.value) }))}
                      className="w-full accent-[#22D3EE] cursor-pointer"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-[#9AB5C1]">
                      <span>Детализация (чувствительность)</span>
                      <span className="font-mono tabular-nums text-[#E6F1F5]">{cfg.textureSensitivity.toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={3.0}
                      step={0.1}
                      value={cfg.textureSensitivity}
                      onChange={(e) => setCfg((p) => ({ ...p, textureSensitivity: Number(e.target.value) }))}
                      className="w-full accent-[#22D3EE] cursor-pointer"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-[#9AB5C1]">
                      <span>Дальность деталей</span>
                      <span className="font-mono tabular-nums text-[#E6F1F5]">{cfg.textureRange} бл.</span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={128}
                      step={1}
                      value={cfg.textureRange}
                      onChange={(e) => setCfg((p) => ({ ...p, textureRange: Number(e.target.value) }))}
                      className="w-full accent-[#22D3EE] cursor-pointer"
                    />
                  </label>
                </div>
              )}
            </section>

            {/* Atmospheric Fog & Smoke */}
            <section className="space-y-2.5 pt-3 border-t border-[#152B3A]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#67E8F9]">Туман и дымка (шаг 1)</span>
                <button
                  type="button"
                  onClick={() => setCfg((p) => ({ ...p, fogEnabled: !p.fogEnabled }))}
                  className={`px-2.5 py-0.5 rounded text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                    cfg.fogEnabled
                      ? 'bg-[#103242] border-[#22D3EE]/50 text-[#67E8F9]'
                      : 'bg-[#091520] border-[#1A3344] text-[#7A98A6]'
                  }`}
                >
                  {cfg.fogEnabled ? 'Вкл' : 'Выкл'}
                </button>
              </div>

              {cfg.fogEnabled && (
                <div className="space-y-2">
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-[#9AB5C1]">
                      <span>Начало затухания</span>
                      <span className="font-mono tabular-nums text-[#E6F1F5]">{cfg.fogStart} бл.</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={128}
                      step={1}
                      value={cfg.fogStart}
                      onChange={(e) => {
                        const start = Number(e.target.value);
                        setCfg((p) => ({ ...p, fogStart: start, fogEnd: Math.max(p.fogEnd, start + 4) }));
                      }}
                      className="w-full accent-[#22D3EE] cursor-pointer"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-[#9AB5C1]">
                      <span>Полное затухание</span>
                      <span className="font-mono tabular-nums text-[#E6F1F5]">{cfg.fogEnd} бл.</span>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={256}
                      step={1}
                      value={cfg.fogEnd}
                      onChange={(e) => {
                        const end = Number(e.target.value);
                        setCfg((p) => ({ ...p, fogEnd: end, fogStart: Math.min(p.fogStart, end - 4) }));
                      }}
                      className="w-full accent-[#22D3EE] cursor-pointer"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-[#9AB5C1]">
                      <span>Плотность тумана на блоках</span>
                      <span className="font-mono tabular-nums text-[#E6F1F5]">{cfg.fogHaze}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={cfg.fogHaze}
                      onChange={(e) => setCfg((p) => ({ ...p, fogHaze: Number(e.target.value) }))}
                      className="w-full accent-[#22D3EE] cursor-pointer"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-[#9AB5C1]">
                      <span>Дрейфующий дым / волны</span>
                      <span className="font-mono tabular-nums text-[#E6F1F5]">{cfg.fogSmoke}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={cfg.fogSmoke}
                      onChange={(e) => setCfg((p) => ({ ...p, fogSmoke: Number(e.target.value) }))}
                      className="w-full accent-[#22D3EE] cursor-pointer"
                    />
                  </label>
                </div>
              )}
            </section>

            {/* Cleanliness filters */}
            <section className="space-y-2 pt-3 border-t border-[#152B3A]">
              <span className="block text-xs font-semibold text-[#67E8F9]">Фильтры чистоты</span>
              <div className="grid grid-cols-1 gap-1.5 text-xs text-[#C6DAE4]">
                {[
                  { key: 'hideNametags' as const, label: 'Скрывать ники и тени сущностей' },
                  { key: 'hideHand' as const, label: 'Скрывать руку и предмет (карты затемнены всегда)' },
                  { key: 'hideParticles' as const, label: 'Скрывать частицы и эффекты' },
                ].map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#091520] border border-[#162D3D] cursor-pointer"
                  >
                    <span>{item.label}</span>
                    <input
                      type="checkbox"
                      checked={cfg[item.key]}
                      onChange={(e) => setCfg((p) => ({ ...p, [item.key]: e.target.checked }))}
                      className="accent-[#22D3EE] w-4 h-4"
                    />
                  </label>
                ))}
              </div>
            </section>
          </div>

          {/* RIGHT: Live Preview & Export */}
          <div className="flex flex-col justify-between p-5 bg-[#04090F] gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#9EC4D4]">
                  <Sparkles className="w-3.5 h-3.5 text-[#22D3EE]" />
                  <span>Предпросмотр скалк-режима</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewSneakActive((v) => !v)}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap shrink-0 ${
                      previewSneakActive
                        ? 'bg-[#103242] border-[#22D3EE]/55 text-[#67E8F9]'
                        : 'bg-[#091520] border-[#193242] text-[#9BB7C3] hover:text-white'
                    }`}
                    title="Проверить расширение обзора на Shift"
                  >
                    <Eye className="w-3 h-3" />
                    <span>{previewSneakActive ? 'Shift зажат' : 'Тест Shift'}</span>
                  </button>
                  <span className="text-[11px] font-mono tabular-nums text-[#E6F1F5]">{cfg.hex}</span>
                </div>
              </div>

              <div className="relative rounded-xl overflow-hidden border border-[#22D3EE]/25 bg-black shadow-inner">
                <canvas ref={canvasRef} width={540} height={320} className="w-full h-auto block" />
              </div>

              <div className="rounded-xl bg-[#08131C] border border-[#183140] p-3.5 text-xs text-[#9CB7C4] space-y-1.5">
                <p className="text-[#E6F1F5] font-medium">Что включено в сборку:</p>
                <p>
                  • Зажатие <strong className="text-[#E6F1F5]">Shift</strong> на открытом месте плавно раздвигает
                  даль до {Math.round(cfg.fogEnd * (cfg.sneakFocusEnabled ? cfg.sneakRangeBoost : 1))} бл.
                </p>
                <p>
                  • Меню Iris разбито по категориям на русском и английском + встроена панель ввода HEX (0–F).
                </p>
                <p>• Все слайдеры крутятся с шагом 1 прямо в настройках Iris в игре.</p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDownloadCustomZip}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#103849] hover:bg-[#154A61] border border-[#22D3EE]/60 text-sm font-semibold text-white transition-colors shadow-[0_8px_28px_rgba(34,211,238,0.18)] whitespace-nowrap shrink-0"
            >
              {downloadedName ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>Скачано: {downloadedName}</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 text-[#22D3EE]" />
                  <span>Скачать .zip с цветом {cfg.hex}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
