import * as THREE from 'three';

function makePixelCanvas(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function seededNoise(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

export interface MinecraftWorldTextures {
  deepslate: THREE.CanvasTexture;
  sculkTop: THREE.CanvasTexture;
  deepslateBrick: THREE.CanvasTexture;
  lanternGlow: THREE.CanvasTexture;
  sculkCrystal: THREE.CanvasTexture;
  skyBackdrop: THREE.CanvasTexture;
}

export function createMinecraftWorldTextures(maxAnisotropy: number): MinecraftWorldTextures {
  const deepslate = makePixelCanvas(16, (ctx) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const r = seededNoise(x, y, 11);
        const shade = Math.floor(24 + r * 20);
        const streak = (y % 4 === 0 && x % 3 !== 0) ? -4 : 0;
        ctx.fillStyle = `rgb(${shade + streak}, ${shade + 4 + streak}, ${shade + 9 + streak})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
  deepslate.anisotropy = maxAnisotropy;

  const sculkTop = makePixelCanvas(16, (ctx) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const n = seededNoise(x, y, 27);
        const vein =
          (Math.abs(x - 7.5) < 1.2 && y > 2 && y < 13) ||
          (Math.abs(y - 8) < 1.1 && x > 3 && x < 12) ||
          n > 0.87;
        if (vein) {
          ctx.fillStyle = n > 0.91 ? '#22D3EE' : '#0E7490';
        } else {
          const base = Math.floor(9 + n * 12);
          ctx.fillStyle = `rgb(${base}, ${base + 11}, ${base + 16})`;
        }
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
  sculkTop.anisotropy = maxAnisotropy;

  const deepslateBrick = makePixelCanvas(16, (ctx) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const isMortar = y === 0 || y === 8 || (y < 8 ? x === 0 : x === 8);
        const n = seededNoise(x, y, 42);
        if (isMortar) {
          ctx.fillStyle = '#0D1318';
        } else {
          const b = Math.floor(30 + n * 16);
          ctx.fillStyle = `rgb(${b}, ${b + 5}, ${b + 10})`;
        }
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
  deepslateBrick.anisotropy = maxAnisotropy;

  const lanternGlow = makePixelCanvas(16, (ctx) => {
    ctx.fillStyle = '#0F1C26';
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = '#155E75';
    ctx.fillRect(3, 3, 10, 10);
    ctx.fillStyle = '#22D3EE';
    ctx.fillRect(5, 5, 6, 6);
    ctx.fillStyle = '#CCFBF1';
    ctx.fillRect(6, 6, 4, 4);
  });

  const sculkCrystal = makePixelCanvas(16, (ctx) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const n = seededNoise(x, y, 91);
        ctx.fillStyle = n > 0.68 ? '#67E8F9' : n > 0.35 ? '#0D9488' : '#083344';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });

  const skyBackdrop = makePixelCanvas(64, (ctx) => {
    const grad = ctx.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, '#040910');
    grad.addColorStop(0.55, '#081520');
    grad.addColorStop(1, '#0D212F');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  });

  return {
    deepslate,
    sculkTop,
    deepslateBrick,
    lanternGlow,
    sculkCrystal,
    skyBackdrop,
  };
}

/**
 * Generates an authentic 8x8 blocky Minecraft face texture on CanvasTexture.
 */
export function createPlayerFaceTexture(skinColor: string, hairColor: string): THREE.CanvasTexture {
  return makePixelCanvas(8, (ctx) => {
    ctx.fillStyle = skinColor;
    ctx.fillRect(0, 0, 8, 8);

    // Hair / helmet top & sideburns
    ctx.fillStyle = hairColor;
    ctx.fillRect(0, 0, 8, 2);
    ctx.fillRect(0, 2, 1, 2);
    ctx.fillRect(7, 2, 1, 2);

    // Eyes (white sclera + dark pupils)
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(1, 3, 2, 1);
    ctx.fillRect(5, 3, 2, 1);
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(2, 3, 1, 1);
    ctx.fillRect(5, 3, 1, 1);

    // Nose & mouth shadow
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(3, 4, 2, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.fillRect(2, 6, 4, 1);
  });
}
