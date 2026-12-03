import * as THREE from 'three';

const textureCache = new Map<string, THREE.CanvasTexture>();

/**
 * Generates a realistic birch/pine plywood texture for table border walls and wooden props.
 */
export function getBirchPlywoodTexture(repeatX = 4, repeatY = 1): THREE.CanvasTexture {
  const key = `birch-${repeatX}-${repeatY}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  if (typeof document === 'undefined') {
    return new THREE.CanvasTexture(null as unknown as HTMLCanvasElement);
  }

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Warm natural Scandinavian birch base
  const grad = ctx.createLinearGradient(0, 0, 512, 256);
  grad.addColorStop(0, '#dfc195');
  grad.addColorStop(0.5, '#d5b280');
  grad.addColorStop(1, '#dec092');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle longitudinal wood grain fibers & knots
  for (let i = 0; i < 140; i++) {
    const y = (i / 140) * 256;
    const alpha = 0.04 + (i % 5) * 0.015;
    ctx.strokeStyle = i % 2 === 0 ? `rgba(138, 94, 48, ${alpha})` : `rgba(250, 235, 208, ${alpha})`;
    ctx.lineWidth = 1 + (i % 3);
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) {
      const wave = Math.sin(x * 0.02 + i * 0.45) * 3.5;
      ctx.lineTo(x, y + wave);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  textureCache.set(key, tex);
  return tex;
}

/**
 * Generates a natural beechwood Jenga block face texture with a crisp dark-printed Cyrillic letter (А, Б, В, Г, Д).
 */
export function getJengaBookLetterTexture(letter: string): THREE.CanvasTexture {
  const key = `jenga-book-${letter}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  if (typeof document === 'undefined') {
    return new THREE.CanvasTexture(null as unknown as HTMLCanvasElement);
  }

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  // Natural beechwood background
  ctx.fillStyle = '#cfa670';
  ctx.fillRect(0, 0, 256, 128);

  // Fine beech wood grain flecks
  ctx.fillStyle = 'rgba(125, 80, 38, 0.16)';
  for (let i = 0; i < 95; i++) {
    const gx = (i * 47) % 250;
    const gy = (i * 29) % 124;
    ctx.fillRect(gx, gy, 14, 1.8);
  }

  // Subtle book spine bands
  ctx.fillStyle = 'rgba(70, 40, 18, 0.25)';
  ctx.fillRect(22, 0, 5, 128);
  ctx.fillRect(229, 0, 5, 128);

  // Crisp Cyrillic letter in center
  ctx.fillStyle = '#1e1b18';
  ctx.font = '900 76px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, 128, 67);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  textureCache.set(key, tex);
  return tex;
}

/**
 * Generates a porous yellow foam sponge texture.
 */
export function getSpongeFoamTexture(): THREE.CanvasTexture {
  const key = 'sponge-foam';
  const cached = textureCache.get(key);
  if (cached) return cached;

  if (typeof document === 'undefined') {
    return new THREE.CanvasTexture(null as unknown as HTMLCanvasElement);
  }

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 256, 256);

  // Hundreds of tiny open-cell pores
  for (let i = 0; i < 700; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    const r = 1 + (i % 3) * 0.9;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(180, 120, 8, 0.38)' : 'rgba(254, 240, 138, 0.45)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(key, tex);
  return tex;
}

/**
 * Subtle molded-plastic micro-surface normal map for LEGO ABS parts.
 * Real injection-moulded bricks are never perfectly flat: this adds the faint
 * tool-mark / grain variation that catches studio highlights on clearcoat.
 */
export function getAbsPlasticNormalTexture(): THREE.CanvasTexture {
  const key = 'abs-plastic-normal';
  const cached = textureCache.get(key);
  if (cached) return cached;

  if (typeof document === 'undefined') {
    return new THREE.CanvasTexture(null as unknown as HTMLCanvasElement);
  }

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(size, size);

  const hash = (x: number, y: number) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const smoothStep = (t: number) => t * t * (3 - 2 * t);
  const valueNoise = (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = smoothStep(x - xi);
    const yf = smoothStep(y - yi);
    const a = hash(xi, yi);
    const b = hash(xi + 1, yi);
    const c = hash(xi, yi + 1);
    const d = hash(xi + 1, yi + 1);
    return (a * (1 - xf) + b * xf) * (1 - yf) + (c * (1 - xf) + d * xf) * yf;
  };
  const heightAt = (x: number, y: number) =>
    valueNoise(x * 0.28, y * 0.28) * 0.55 +
    valueNoise(x * 0.85, y * 0.85) * 0.32 +
    valueNoise(x * 2.4, y * 2.4) * 0.13;

  const strength = 1.35;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (heightAt(x + 1, y) - heightAt(x - 1, y)) * strength;
      const dy = (heightAt(x, y + 1) - heightAt(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      image.data[i] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      image.data[i + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      image.data[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  // Normal maps must stay in linear space, never sRGB.
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = 4;
  textureCache.set(key, tex);
  return tex;
}

/**
 * Soft radial white LED light spot texture projected onto the mat below each ColorSensor.
 */
export function getSensorSpotGlowTexture(): THREE.CanvasTexture {
  const key = 'sensor-spot-glow';
  const cached = textureCache.get(key);
  if (cached) return cached;

  if (typeof document === 'undefined') {
    return new THREE.CanvasTexture(null as unknown as HTMLCanvasElement);
  }

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
  grad.addColorStop(0.28, 'rgba(224, 242, 254, 0.78)');
  grad.addColorStop(0.65, 'rgba(56, 189, 248, 0.22)');
  grad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(key, tex);
  return tex;
}
