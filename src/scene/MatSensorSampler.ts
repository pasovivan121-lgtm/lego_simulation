import { fieldMmToMatUV } from '../projects/matMapping';
import { ColorSensorReading, LegoColorName, LegoPort, TableConfig } from '../projects/types';

/**
 * Offscreen HTML5 Canvas Optical Sensor Sampler.
 * Renders the exact mat texture (including rotation, fit/stretch, and wall margins)
 * onto an in-memory canvas and caches the pixel buffer for zero-allocation 120Hz sampling.
 */
export class MatSensorSampler {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private pixelData: Uint8ClampedArray | null = null;
  private bufWidth = 2048;
  private bufHeight = 1024;
  private tableWidthMm = 1400;
  private tableDepthMm = 700;
  private lastCacheKey = '';

  // 9-point circular optical kernel (center + 8 ring points) simulating 8mm LED sensor spot
  private static readonly KERNEL_OFFSETS: readonly [number, number][] = [
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [0.707, 0.707],
    [-0.707, 0.707],
    [0.707, -0.707],
    [-0.707, -0.707],
  ];

  constructor() {
    if (typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.canvas.width = this.bufWidth;
      this.canvas.height = this.bufHeight;
      this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    }
  }

  public getCanvas(): HTMLCanvasElement | null {
    return this.canvas;
  }

  public async updateFromTableConfig(table: TableConfig): Promise<void> {
    const key = [
      table.widthMm,
      table.depthMm,
      table.matFitMode,
      table.matRotationDeg,
      table.matMarginXMm,
      table.matMarginZMm,
      table.matDataUrl ? table.matDataUrl.length + ':' + table.matDataUrl.slice(-48) : 'none',
    ].join('|');

    if (key === this.lastCacheKey && this.pixelData) {
      return;
    }
    this.lastCacheKey = key;
    this.tableWidthMm = Math.max(100, table.widthMm);
    this.tableDepthMm = Math.max(100, table.depthMm);

    if (!this.canvas || !this.ctx) return;

    // Match aspect ratio with high pixel density (2 px/mm up to 2800px for crisp vinyl rendering)
    const scale = Math.min(2800 / this.tableWidthMm, 2048 / this.tableDepthMm, 2);
    this.bufWidth = Math.max(256, Math.round(this.tableWidthMm * scale));
    this.bufHeight = Math.max(256, Math.round(this.tableDepthMm * scale));
    this.canvas.width = this.bufWidth;
    this.canvas.height = this.bufHeight;

    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // Matte birch wood table base beneath any margin gaps
    ctx.fillStyle = '#d5b280';
    ctx.fillRect(0, 0, this.bufWidth, this.bufHeight);

    if (!table.matDataUrl) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, this.bufWidth, this.bufHeight);
      this.pixelData = ctx.getImageData(0, 0, this.bufWidth, this.bufHeight).data;
      return;
    }

    const img = await this.loadImage(table.matDataUrl);
    if (!img) {
      this.pixelData = ctx.getImageData(0, 0, this.bufWidth, this.bufHeight).data;
      return;
    }

    const pxPerMmX = this.bufWidth / this.tableWidthMm;
    const pxPerMmZ = this.bufHeight / this.tableDepthMm;

    const marginX = table.matMarginXMm * pxPerMmX;
    const marginZ = table.matMarginZMm * pxPerMmZ;

    let drawW = this.bufWidth - marginX * 2;
    let drawH = this.bufHeight - marginZ * 2;

    const rot = table.matRotationDeg;
    const imgAspect =
      rot === 90 || rot === 270 ? img.height / Math.max(1, img.width) : img.width / Math.max(1, img.height);
    const targetAspect = drawW / Math.max(1, drawH);

    if (table.matFitMode === 'fit') {
      if (imgAspect > targetAspect) {
        drawH = drawW / imgAspect;
      } else {
        drawW = drawH * imgAspect;
      }
    }

    ctx.save();
    const cx =
      table.matFitMode === 'calibrated' ? marginX + drawW * 0.5 : this.bufWidth * 0.5 + marginX;
    const cy =
      table.matFitMode === 'calibrated' ? this.bufHeight - marginZ - drawH * 0.5 : this.bufHeight * 0.5 - marginZ;

    ctx.translate(cx, cy);
    ctx.rotate((rot * Math.PI) / 180);

    if (rot === 90 || rot === 270) {
      ctx.drawImage(img, -drawH * 0.5, -drawW * 0.5, drawH, drawW);
    } else {
      ctx.drawImage(img, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
    }
    ctx.restore();

    this.pixelData = ctx.getImageData(0, 0, this.bufWidth, this.bufHeight).data;
  }

  private loadImage(src: string): Promise<HTMLImageElement | null> {
    return new Promise((resolve) => {
      if (typeof Image === 'undefined') {
        resolve(null);
        return;
      }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  /**
   * Samples the mat at field coordinates (fieldXMm: 0..widthMm, fieldZMm: 0..depthMm)
   * using a circular optical aperture kernel.
   */
  public sampleSensor(
    port: LegoPort,
    fieldXMm: number,
    fieldZMm: number,
    apertureRadiusMm = 4
  ): ColorSensorReading {
    if (
      !this.pixelData ||
      fieldXMm < 0 ||
      fieldXMm > this.tableWidthMm ||
      fieldZMm < 0 ||
      fieldZMm > this.tableDepthMm
    ) {
      return {
        port,
        reflection: 5,
        r: 5,
        g: 5,
        b: 5,
        h: 0,
        s: 0,
        v: 5,
        color: 'NONE',
        worldXMm: Math.round(fieldXMm),
        worldZMm: Math.round(fieldZMm),
      };
    }

    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    const count = MatSensorSampler.KERNEL_OFFSETS.length;

    for (let i = 0; i < count; i++) {
      const [ox, oz] = MatSensorSampler.KERNEL_OFFSETS[i];
      const sx = fieldXMm + ox * apertureRadiusMm;
      const sz = fieldZMm + oz * apertureRadiusMm;

      // Shared mat mapping: u across, v down the printed image.
      const [matU, matV] = fieldMmToMatUV(sx, sz, {
        widthMm: this.tableWidthMm,
        depthMm: this.tableDepthMm,
      });
      const px = Math.max(0, Math.min(this.bufWidth - 1, Math.round(matU * this.bufWidth)));
      const py = Math.max(0, Math.min(this.bufHeight - 1, Math.round(matV * this.bufHeight)));

      const idx = (py * this.bufWidth + px) * 4;
      sumR += this.pixelData[idx];
      sumG += this.pixelData[idx + 1];
      sumB += this.pixelData[idx + 2];
    }

    const avgR255 = sumR / count;
    const avgG255 = sumG / count;
    const avgB255 = sumB / count;

    const rPct = Math.round((avgR255 / 255) * 100);
    const gPct = Math.round((avgG255 / 255) * 100);
    const bPct = Math.round((avgB255 / 255) * 100);

    // Relative luminance (0..100%)
    const reflection = Math.round(
      ((0.2126 * avgR255 + 0.7152 * avgG255 + 0.0722 * avgB255) / 255) * 100
    );

    const { h, s, v } = MatSensorSampler.rgbToHsv(avgR255, avgG255, avgB255);
    const color = MatSensorSampler.classifyLegoColor(h, s, v, reflection);

    return {
      port,
      reflection,
      r: rPct,
      g: gPct,
      b: bPct,
      h,
      s,
      v,
      color,
      worldXMm: Math.round(fieldXMm),
      worldZMm: Math.round(fieldZMm),
    };
  }

  public static rgbToHsv(r255: number, g255: number, b255: number): { h: number; s: number; v: number } {
    const r = r255 / 255;
    const g = g255 / 255;
    const b = b255 / 255;

    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;

    let h = 0;
    const s = max === 0 ? 0 : d / max;
    const v = max;

    if (d > 0.0001) {
      if (max === r) {
        h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
      } else if (max === g) {
        h = ((b - r) / d + 2) * 60;
      } else {
        h = ((r - g) / d + 4) * 60;
      }
    }

    return {
      h: Math.round(h) % 360,
      s: Math.round(s * 100),
      v: Math.round(v * 100),
    };
  }

  public static classifyLegoColor(
    h: number,
    s: number,
    v: number,
    reflection: number
  ): LegoColorName {
    if (v <= 22 || reflection <= 18) return 'BLACK';
    if (s <= 18 && v >= 72) return 'WHITE';
    if (s <= 22) return 'NONE';

    if (h >= 340 || h < 22) return 'RED';
    if (h >= 35 && h < 72) return 'YELLOW';
    if (h >= 80 && h < 168) return 'GREEN';
    if (h >= 185 && h < 265) return 'BLUE';
    return 'NONE';
  }
}
