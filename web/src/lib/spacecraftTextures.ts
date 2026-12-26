import * as THREE from 'three';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface SpacecraftPBRTextures {
  solarBlueMap: THREE.CanvasTexture;
  solarGoldMap: THREE.CanvasTexture;
  solarBumpMap: THREE.CanvasTexture;
  goldFoilMap: THREE.CanvasTexture;
  goldFoilBumpMap: THREE.CanvasTexture;
  dishBumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeSolarCanvas(base: string, cell: string, busbar: string): HTMLCanvasElement {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // Photovoltaic silicon cells
  const cols = 16;
  const rows = 6;
  const cw = w / cols;
  const rh = h / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = cell;
      ctx.fillRect(c * cw + 1.5, r * rh + 1.5, cw - 3, rh - 3);
      // Thin internal silver grid lines
      ctx.strokeStyle = 'rgba(220,232,248,0.22)';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(c * cw + cw * 0.5, r * rh + 1.5);
      ctx.lineTo(c * cw + cw * 0.5, (r + 1) * rh - 1.5);
      ctx.stroke();
    }
  }
  // Major busbars
  ctx.fillStyle = busbar;
  ctx.fillRect(0, h * 0.5 - 1.5, w, 3);
  return canvas;
}

let cached: SpacecraftPBRTextures | null = null;

export function getSpacecraftTextures(): SpacecraftPBRTextures {
  if (cached) return cached;

  const blueCanvas = makeSolarCanvas('#0c1729', '#1a3c6b', '#b8c7db');
  const goldSolarCanvas = makeSolarCanvas('#2c1c0c', '#8f5d24', '#d9c496');

  const bumpSolarCanvas = document.createElement('canvas');
  bumpSolarCanvas.width = 256;
  bumpSolarCanvas.height = 128;
  const sb = bumpSolarCanvas.getContext('2d')!;
  sb.fillStyle = '#d0d0d0';
  sb.fillRect(0, 0, 256, 128);
  sb.strokeStyle = '#303030';
  sb.lineWidth = 2;
  for (let x = 0; x <= 256; x += 16) {
    sb.beginPath();
    sb.moveTo(x, 0);
    sb.lineTo(x, 128);
    sb.stroke();
  }
  for (let y = 0; y <= 128; y += 21.3) {
    sb.beginPath();
    sb.moveTo(0, y);
    sb.lineTo(256, y);
    sb.stroke();
  }

  // Crinkled gold MLI Kapton thermal foil
  const foilCanvas = document.createElement('canvas');
  foilCanvas.width = 256;
  foilCanvas.height = 256;
  const fc = foilCanvas.getContext('2d')!;
  fc.fillStyle = '#d4a13d';
  fc.fillRect(0, 0, 256, 256);

  const foilBumpCanvas = document.createElement('canvas');
  foilBumpCanvas.width = 256;
  foilBumpCanvas.height = 256;
  const fb = foilBumpCanvas.getContext('2d')!;
  fb.fillStyle = '#808080';
  fb.fillRect(0, 0, 256, 256);

  const rand = seededRand(777);
  for (let i = 0; i < 240; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 6 + rand() * 20;
    fc.fillStyle = rand() > 0.45 ? 'rgba(245, 206, 108, 0.36)' : 'rgba(138, 92, 22, 0.34)';
    fc.beginPath();
    fc.moveTo(x, y);
    fc.lineTo(x + (rand() - 0.5) * r * 2, y + (rand() - 0.5) * r * 2);
    fc.lineTo(x + (rand() - 0.5) * r * 2, y + (rand() - 0.5) * r * 2);
    fc.closePath();
    fc.fill();

    fb.fillStyle = rand() > 0.5 ? 'rgba(235,235,235,0.42)' : 'rgba(30,30,30,0.42)';
    fb.beginPath();
    fb.moveTo(x, y);
    fb.lineTo(x + (rand() - 0.5) * r * 2, y + (rand() - 0.5) * r * 2);
    fb.lineTo(x + (rand() - 0.5) * r * 2, y + (rand() - 0.5) * r * 2);
    fb.closePath();
    fb.fill();
  }

  // Parabolic dish subtle panel ribbing
  const dishCanvas = document.createElement('canvas');
  dishCanvas.width = 256;
  dishCanvas.height = 256;
  const dc = dishCanvas.getContext('2d')!;
  dc.fillStyle = '#c8c8c8';
  dc.fillRect(0, 0, 256, 256);
  dc.strokeStyle = '#606060';
  dc.lineWidth = 1.4;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    dc.beginPath();
    dc.moveTo(128, 128);
    dc.lineTo(128 + Math.cos(a) * 128, 128 + Math.sin(a) * 128);
    dc.stroke();
  }

  const solarBlueMap = new THREE.CanvasTexture(blueCanvas);
  solarBlueMap.colorSpace = THREE.SRGBColorSpace;
  solarBlueMap.anisotropy = 4;

  const solarGoldMap = new THREE.CanvasTexture(goldSolarCanvas);
  solarGoldMap.colorSpace = THREE.SRGBColorSpace;
  solarGoldMap.anisotropy = 4;

  const solarBumpMap = new THREE.CanvasTexture(bumpSolarCanvas);
  const goldFoilMap = new THREE.CanvasTexture(foilCanvas);
  goldFoilMap.colorSpace = THREE.SRGBColorSpace;
  const goldFoilBumpMap = new THREE.CanvasTexture(foilBumpCanvas);
  const dishBumpMap = new THREE.CanvasTexture(dishCanvas);

  cached = {
    solarBlueMap,
    solarGoldMap,
    solarBumpMap,
    goldFoilMap,
    goldFoilBumpMap,
    dishBumpMap,
    dispose: () => {
      solarBlueMap.dispose();
      solarGoldMap.dispose();
      solarBumpMap.dispose();
      goldFoilMap.dispose();
      goldFoilBumpMap.dispose();
      dishBumpMap.dispose();
      cached = null;
    },
  };
  return cached;
}
