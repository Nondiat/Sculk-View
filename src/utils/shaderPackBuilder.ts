export interface ShaderPackConfig {
  hex: string; // e.g. "#22D3EE"
  r: number;   // 0..255
  g: number;   // 0..255
  b: number;   // 0..255
  thickness: number;        // 0.5..3.0 step 0.1
  depthSensitivity: number; // 0.2..4.0 step 0.1
  normalSensitivity: number;// 0.10..1.50 step 0.05
  fogEnabled: boolean;
  fogStart: number;         // 0..128 step 1
  fogEnd: number;           // 8..256 step 1
  fogHaze: number;          // 0..100 step 1
  fogSmoke: number;         // 0..100 step 1
  textureOutline: boolean;
  textureStrength: number;    // 0..100 step 1
  textureSensitivity: number; // 0.2..3.0 step 0.1
  textureRange: number;       // 4..128 step 1
  sneakFocusEnabled: boolean;
  sneakRangeBoost: number;    // 1.1..2.5 step 0.1
  sneakVignette: number;      // 0..100 step 1
  hideNametags: boolean;
  hideHand: boolean;
  hideParticles: boolean;
  lockHexMode: boolean;     // true => USE_HEX_OVERRIDE 1, false => RGB sliders active with baked HEX
}

export const DEFAULT_SHADER_CONFIG: ShaderPackConfig = {
  hex: '#22D3EE',
  r: 34,
  g: 211,
  b: 238,
  thickness: 1.0,
  depthSensitivity: 1.4,
  normalSensitivity: 0.55,
  fogEnabled: true,
  fogStart: 12,
  fogEnd: 96,
  fogHaze: 22,
  fogSmoke: 35,
  textureOutline: true,
  textureStrength: 70,
  textureSensitivity: 1.0,
  textureRange: 36,
  sneakFocusEnabled: true,
  sneakRangeBoost: 1.8,
  sneakVignette: 35,
  hideNametags: true,
  hideHand: false,
  hideParticles: true,
  lockHexMode: false,
};

const RAW_SHADER_MODULES = import.meta.glob(
  '../../shaders/**/*.{vsh,fsh,glsl,properties,lang}',
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>;

export function parseHexColor(input: string): { hex: string; r: number; g: number; b: number } | null {
  let clean = input.trim().replace(/^#/, '').replace(/^0x/i, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    clean = clean
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return null;
  }
  const upper = clean.toUpperCase();
  const value = parseInt(upper, 16);
  return {
    hex: `#${upper}`,
    r: (value >> 16) & 0xff,
    g: (value >> 8) & 0xff,
    b: value & 0xff,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const hexByte = (v: number) => clampByte(v).toString(16).padStart(2, '0').toUpperCase();
  return `#${hexByte(r)}${hexByte(g)}${hexByte(b)}`;
}

function intRange(start: number, end: number): string {
  const arr: number[] = [];
  for (let i = start; i <= end; i++) arr.push(i);
  return arr.join(' ');
}

function floatRange(start: number, count: number, step: number, digits: number): string {
  const arr: string[] = [];
  for (let i = 0; i < count; i++) {
    arr.push((start + i * step).toFixed(digits));
  }
  return arr.join(' ');
}

export function generateConfigGlsl(cfg: ShaderPackConfig): string {
  const nibbleList = intRange(0, 15);
  const rList = intRange(0, 255);
  const thickList = floatRange(0.5, 26, 0.1, 1);
  const depthList = floatRange(0.2, 39, 0.1, 1);
  const normList = floatRange(0.1, 29, 0.05, 2);
  const texSensList = floatRange(0.2, 29, 0.1, 1);
  const texRangeList = intRange(4, 128);
  const fogStartList = intRange(0, 128);
  const fogEndList = intRange(8, 256);
  const boostList = floatRange(1.1, 15, 0.1, 1);
  const pctList = intRange(0, 100);

  const hexClean = cfg.hex.replace(/^#/, '').toUpperCase().padStart(6, '0').slice(0, 6);
  const d1 = parseInt(hexClean[0] ?? '2', 16) || 0;
  const d2 = parseInt(hexClean[1] ?? '2', 16) || 0;
  const d3 = parseInt(hexClean[2] ?? 'D', 16) || 0;
  const d4 = parseInt(hexClean[3] ?? '3', 16) || 0;
  const d5 = parseInt(hexClean[4] ?? 'E', 16) || 0;
  const d6 = parseInt(hexClean[5] ?? 'E', 16) || 0;

  const clampInt = (v: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(v)));

  const r = clampInt(cfg.r, 0, 255);
  const g = clampInt(cfg.g, 0, 255);
  const b = clampInt(cfg.b, 0, 255);
  const texStrength = clampInt(cfg.textureStrength, 0, 100);
  const texRange = clampInt(cfg.textureRange, 4, 128);
  const fogStart = clampInt(cfg.fogStart, 0, 128);
  const fogEnd = clampInt(cfg.fogEnd, Math.max(8, fogStart + 2), 256);
  const fogHaze = clampInt(cfg.fogHaze, 0, 100);
  const fogSmoke = clampInt(cfg.fogSmoke, 0, 100);
  const sneakVig = clampInt(cfg.sneakVignette, 0, 100);

  return `#ifndef SCULK_ECHO_CONFIG_GLSL
#define SCULK_ECHO_CONFIG_GLSL

// ============================================================================
// Sculk Echo Outline Shader (Iris / Minecraft 26.3)
// ============================================================================
// 1) Режим цвета:
//    0 = RGB-слайдеры с шагом 1 (0..255)
//    1 = Панель ввода HEX в меню Iris (HEX_D1..HEX_D6 или пресеты)
//    2 = Жёсткий код OUTLINE_HEX из файла config.glsl (0xRRGGBB)
#define USE_HEX_OVERRIDE ${cfg.lockHexMode ? 1 : 0} // [0 1 2]

// 2) Внутриигровая панель ввода HEX (#D1 D2 D3 D4 D5 D6, где 10..15 = A..F)
#define HEX_PRESET 0 // [0 1 2 3 4 5 6]
#define HEX_D1 ${d1} // [${nibbleList}]
#define HEX_D2 ${d2} // [${nibbleList}]
#define HEX_D3 ${d3} // [${nibbleList}]
#define HEX_D4 ${d4} // [${nibbleList}]
#define HEX_D5 ${d5} // [${nibbleList}]
#define HEX_D6 ${d6} // [${nibbleList}]

// 3) Фиксированный HEX для режима 2 (сгенерирован с кодом #${hexClean}):
#define OUTLINE_HEX 0x${hexClean}

// 4) RGB-слайдеры с единичным шагом (0..255, шаг 1)
#define OUTLINE_R ${r} // [${rList}]
#define OUTLINE_G ${g} // [${rList}]
#define OUTLINE_B ${b} // [${rList}]

// 5) Толщина и чувствительность контуров
#define OUTLINE_THICKNESS ${cfg.thickness.toFixed(1)} // [${thickList}]
#define DEPTH_SENSITIVITY ${cfg.depthSensitivity.toFixed(1)} // [${depthList}]
#define NORMAL_SENSITIVITY ${cfg.normalSensitivity.toFixed(2)} // [${normList}]

// 6) Текстурная обводка деталей (позволяет узнавать блоки, руды и предметы)
#define TEXTURE_OUTLINE ${cfg.textureOutline ? 1 : 0} // [0 1]
#define TEXTURE_STRENGTH ${texStrength} // [${pctList}]
#define TEXTURE_SENSITIVITY ${cfg.textureSensitivity.toFixed(1)} // [${texSensList}]
#define TEXTURE_RANGE ${texRange} // [${texRangeList}]

// 7) Атмосферный туман / дым (затухание блоков вдали)
#define FOG_ENABLED ${cfg.fogEnabled ? 1 : 0} // [0 1]
#define FOG_START ${fogStart} // [${fogStartList}]
#define FOG_END ${fogEnd} // [${fogEndList}]
#define FOG_HAZE ${fogHaze} // [${pctList}]
#define FOG_SMOKE ${fogSmoke} // [${pctList}]

// 8) Скалк-фокус на Shift (расширяет обзор на открытой местности / при виде неба)
#define SNEAK_FOCUS_ENABLED ${cfg.sneakFocusEnabled ? 1 : 0} // [0 1]
#define SNEAK_RANGE_BOOST ${cfg.sneakRangeBoost.toFixed(1)} // [${boostList}]
#define SNEAK_VIGNETTE ${sneakVig} // [${pctList}]

// 9) Фильтры чистоты картинки
#define HIDE_NAMETAGS ${cfg.hideNametags ? 1 : 0} // [0 1]
#define HIDE_HAND ${cfg.hideHand ? 1 : 0} // [0 1]
#define HIDE_PARTICLES ${cfg.hideParticles ? 1 : 0} // [0 1]

vec3 getOutlineColor() {
#if USE_HEX_OVERRIDE == 1
    #if HEX_PRESET == 1
        return vec3(34.0, 211.0, 238.0) / 255.0;   // #22D3EE
    #elif HEX_PRESET == 2
        return vec3(0.0, 255.0, 136.0) / 255.0;    // #00FF88
    #elif HEX_PRESET == 3
        return vec3(244.0, 63.0, 94.0) / 255.0;    // #F43F5E
    #elif HEX_PRESET == 4
        return vec3(167.0, 139.0, 250.0) / 255.0;  // #A78BFA
    #elif HEX_PRESET == 5
        return vec3(245.0, 158.0, 11.0) / 255.0;   // #F59E0B
    #elif HEX_PRESET == 6
        return vec3(255.0, 255.0, 255.0) / 255.0;  // #FFFFFF
    #else
        float r = float(HEX_D1 * 16 + HEX_D2) / 255.0;
        float g = float(HEX_D3 * 16 + HEX_D4) / 255.0;
        float b = float(HEX_D5 * 16 + HEX_D6) / 255.0;
        return vec3(r, g, b);
    #endif
#elif USE_HEX_OVERRIDE == 2
    int h = OUTLINE_HEX;
    float r = float((h >> 16) & 0xFF) / 255.0;
    float g = float((h >> 8)  & 0xFF) / 255.0;
    float b = float( h        & 0xFF) / 255.0;
    return vec3(r, g, b);
#else
    return vec3(float(OUTLINE_R), float(OUTLINE_G), float(OUTLINE_B)) / 255.0;
#endif
}

#endif
`;
}

// Precomputed IEEE 802.3 CRC32 lookup table
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildStoredZip(entries: Array<{ name: string; data: Uint8Array }>): Blob {
  const encoder = new TextEncoder();
  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const size = entry.data.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lView = new DataView(localHeader.buffer);
    lView.setUint32(0, 0x04034b50, true);
    lView.setUint16(4, 20, true);     // Version needed: 2.0
    lView.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lView.setUint16(8, 0, true);      // Method 0: STORE
    lView.setUint16(10, dosTime, true);
    lView.setUint16(12, dosDate, true);
    lView.setUint32(14, crc, true);
    lView.setUint32(18, size, true);
    lView.setUint32(22, size, true);
    lView.setUint16(26, nameBytes.length, true);
    lView.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, entry.data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cView = new DataView(centralHeader.buffer);
    cView.setUint32(0, 0x02014b50, true);
    cView.setUint16(4, 20, true);
    cView.setUint16(6, 20, true);
    cView.setUint16(8, 0x0800, true);
    cView.setUint16(10, 0, true);
    cView.setUint16(12, dosTime, true);
    cView.setUint16(14, dosDate, true);
    cView.setUint32(16, crc, true);
    cView.setUint32(20, size, true);
    cView.setUint32(24, size, true);
    cView.setUint16(28, nameBytes.length, true);
    cView.setUint16(30, 0, true);
    cView.setUint16(32, 0, true);
    cView.setUint16(34, 0, true);
    cView.setUint16(36, 0, true);
    cView.setUint32(38, 0, true);
    cView.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + size;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.length;

  const endRecord = new Uint8Array(22);
  const eView = new DataView(endRecord.buffer);
  eView.setUint32(0, 0x06054b50, true);
  eView.setUint16(4, 0, true);
  eView.setUint16(6, 0, true);
  eView.setUint16(8, entries.length, true);
  eView.setUint16(10, entries.length, true);
  eView.setUint32(12, centralSize, true);
  eView.setUint32(16, offset, true);
  eView.setUint16(20, 0, true);

  const blobParts: BlobPart[] = [
    ...localParts.map((u) => new Uint8Array(u)),
    ...centralParts.map((u) => new Uint8Array(u)),
    new Uint8Array(endRecord),
  ];
  return new Blob(blobParts, { type: 'application/zip' });
}

export function buildCustomShaderZip(cfg: ShaderPackConfig): { blob: Blob; fileCount: number; filename: string } {
  const encoder = new TextEncoder();
  const entries: Array<{ name: string; data: Uint8Array }> = [];

  const keys = Object.keys(RAW_SHADER_MODULES).sort();
  for (const key of keys) {
    const idx = key.indexOf('shaders/');
    if (idx === -1) continue;
    const arcPath = key.slice(idx);
    const content = arcPath === 'shaders/config.glsl' ? generateConfigGlsl(cfg) : RAW_SHADER_MODULES[key];
    entries.push({
      name: arcPath,
      data: encoder.encode(content),
    });
  }

  const hexCode = cfg.hex.replace(/^#/, '').toUpperCase() || '22D3EE';
  return {
    blob: buildStoredZip(entries),
    fileCount: entries.length,
    filename: `Sculk-Echo-${hexCode}-26.3.zip`,
  };
}
