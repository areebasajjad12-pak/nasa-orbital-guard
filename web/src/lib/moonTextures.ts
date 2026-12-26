import * as THREE from 'three';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface MoonTextureSet {
  map: THREE.CanvasTexture;
  bumpMap?: THREE.CanvasTexture;
}

function finalizeColor(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function finalizeBump(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 2;
  return tex;
}

function drawCraters(
  ctx: CanvasRenderingContext2D,
  bumpCtx: CanvasRenderingContext2D | null,
  w: number,
  h: number,
  rand: () => number,
  count: number,
  minR: number,
  maxR: number,
  darkAlpha: number,
  rimColor: string
) {
  for (let i = 0; i < count; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = minR + rand() * (maxR - minR);
    ctx.fillStyle = `rgba(32, 28, 24, ${darkAlpha * (0.5 + rand() * 0.6)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = rimColor;
    ctx.lineWidth = Math.max(0.6, r * 0.14);
    ctx.beginPath();
    ctx.arc(x - r * 0.08, y - r * 0.08, r * 1.02, 0, Math.PI * 2);
    ctx.stroke();

    if (bumpCtx) {
      bumpCtx.fillStyle = 'rgba(40,40,40,0.55)';
      bumpCtx.beginPath();
      bumpCtx.arc(x, y, r, 0, Math.PI * 2);
      bumpCtx.fill();
      bumpCtx.strokeStyle = 'rgba(235,235,235,0.48)';
      bumpCtx.lineWidth = Math.max(0.8, r * 0.16);
      bumpCtx.beginPath();
      bumpCtx.arc(x, y, r * 1.04, 0, Math.PI * 2);
      bumpCtx.stroke();
    }
  }
}

export function createMoonTextureSet(moonId: string): MoonTextureSet | null {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bumpCtx = bumpCanvas.getContext('2d')!;
  bumpCtx.fillStyle = '#808080';
  bumpCtx.fillRect(0, 0, w, h);

  if (moonId === 'io') {
    const rand = seededRand(101);
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#c89b3c');
    grad.addColorStop(0.5, '#e6cb55');
    grad.addColorStop(1, '#bd8b34');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Sulfur blotches & silicate lava flows
    for (let i = 0; i < 65; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 8 + rand() * 34;
      const colors = ['#f2e483', '#d4862f', '#a65422', '#c8b048'];
      const g = ctx.createRadialGradient(x, y, 1, x, y, r);
      const col = colors[Math.floor(rand() * colors.length)];
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(230,203,85,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Dark volcanic calderas
    for (let i = 0; i < 42; i++) {
      const x = rand() * w;
      const y = 18 + rand() * (h - 36);
      const r = 2 + rand() * 6.5;
      ctx.fillStyle = 'rgba(38, 22, 12, 0.85)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(185, 68, 24, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      bumpCtx.fillStyle = '#303030';
      bumpCtx.beginPath();
      bumpCtx.arc(x, y, r, 0, Math.PI * 2);
      bumpCtx.fill();
    }
    return { map: finalizeColor(canvas), bumpMap: finalizeBump(bumpCanvas) };
  }

  if (moonId === 'europa') {
    const rand = seededRand(202);
    ctx.fillStyle = '#ddd7cb';
    ctx.fillRect(0, 0, w, h);

    // Subtle beige icy patches
    for (let i = 0; i < 40; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 18 + rand() * 44;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, rand() > 0.5 ? 'rgba(198,176,148,0.42)' : 'rgba(240,238,232,0.5)');
      g.addColorStop(1, 'rgba(221,215,203,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Reddish-brown tectonic lineae fractures
    for (let i = 0; i < 95; i++) {
      const x1 = rand() * w;
      const y1 = rand() * h;
      const ang = (rand() - 0.5) * Math.PI * 0.9;
      const len = 36 + rand() * 160;
      const cx = x1 + Math.cos(ang) * len * 0.5 + (rand() - 0.5) * 18;
      const cy = y1 + Math.sin(ang) * len * 0.5 + (rand() - 0.5) * 18;
      const x2 = x1 + Math.cos(ang) * len;
      const y2 = y1 + Math.sin(ang) * len;
      ctx.strokeStyle = `rgba(148, 96, 68, ${0.22 + rand() * 0.35})`;
      ctx.lineWidth = 0.7 + rand() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(cx, cy, x2, y2);
      ctx.stroke();

      bumpCtx.strokeStyle = 'rgba(210,210,210,0.4)';
      bumpCtx.lineWidth = 1.2;
      bumpCtx.beginPath();
      bumpCtx.moveTo(x1, y1);
      bumpCtx.quadraticCurveTo(cx, cy, x2, y2);
      bumpCtx.stroke();
    }
    return { map: finalizeColor(canvas), bumpMap: finalizeBump(bumpCanvas) };
  }

  if (moonId === 'ganymede') {
    const rand = seededRand(303);
    ctx.fillStyle = '#a3978a';
    ctx.fillRect(0, 0, w, h);

    // Contrasting dark ancient Galileo Regio patches
    for (let i = 0; i < 24; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 24 + rand() * 58;
      const g = ctx.createRadialGradient(x, y, 4, x, y, r);
      g.addColorStop(0, 'rgba(78, 70, 62, 0.78)');
      g.addColorStop(1, 'rgba(163,151,138,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Bright grooved icy bands
    for (let i = 0; i < 55; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const len = 30 + rand() * 110;
      const a = rand() * Math.PI;
      ctx.strokeStyle = 'rgba(214, 206, 194, 0.25)';
      ctx.lineWidth = 1.2 + rand() * 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.stroke();
    }
    drawCraters(ctx, bumpCtx, w, h, rand, 110, 1.5, 9, 0.35, 'rgba(225,220,210,0.45)');
    return { map: finalizeColor(canvas), bumpMap: finalizeBump(bumpCanvas) };
  }

  if (moonId === 'callisto') {
    const rand = seededRand(404);
    ctx.fillStyle = '#4e4740';
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 32; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 18 + rand() * 44;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, rand() > 0.5 ? 'rgba(60,52,46,0.65)' : 'rgba(104,96,88,0.45)');
      g.addColorStop(1, 'rgba(78,71,64,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Dense bright icy crater speckles typical of Callisto
    drawCraters(ctx, bumpCtx, w, h, rand, 180, 1.2, 6.5, 0.42, 'rgba(195,188,176,0.42)');
    for (let i = 0; i < 160; i++) {
      const x = rand() * w;
      const y = rand() * h;
      ctx.fillStyle = `rgba(225,220,210,${0.28 + rand() * 0.45})`;
      ctx.beginPath();
      ctx.arc(x, y, 0.6 + rand() * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    return { map: finalizeColor(canvas), bumpMap: finalizeBump(bumpCanvas) };
  }

  if (moonId === 'titan') {
    // Dense hazy amber-orange nitrogen atmosphere with subtle polar darkening
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#9c6e32');
    grad.addColorStop(0.18, '#c78c3d');
    grad.addColorStop(0.5, '#dea34a');
    grad.addColorStop(0.82, '#c88d3c');
    grad.addColorStop(1.0, '#9e7034');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const rand = seededRand(505);
    for (let i = 0; i < 22; i++) {
      const y = rand() * h;
      ctx.fillStyle = `rgba(245, 198, 112, ${0.06 + rand() * 0.08})`;
      ctx.fillRect(0, y, w, 6 + rand() * 14);
    }
    return { map: finalizeColor(canvas) };
  }

  if (moonId === 'enceladus') {
    const rand = seededRand(606);
    ctx.fillStyle = '#e7eff5';
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 30; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 16 + rand() * 38;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, 'rgba(202,222,238,0.45)');
      g.addColorStop(1, 'rgba(231,239,245,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Faint icy cyan tiger stripes near south pole
    for (let i = 0; i < 16; i++) {
      const x = rand() * w;
      const y = h * 0.72 + rand() * h * 0.22;
      const len = 32 + rand() * 68;
      ctx.strokeStyle = 'rgba(116, 178, 214, 0.5)';
      ctx.lineWidth = 1.2 + rand() * 1.1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + len * 0.5, y + (rand() - 0.5) * 14, x + len, y + (rand() - 0.5) * 8);
      ctx.stroke();

      bumpCtx.strokeStyle = '#404040';
      bumpCtx.lineWidth = 1.8;
      bumpCtx.beginPath();
      bumpCtx.moveTo(x, y);
      bumpCtx.lineTo(x + len, y);
      bumpCtx.stroke();
    }
    drawCraters(ctx, bumpCtx, w, h, rand, 40, 1.2, 5, 0.14, 'rgba(255,255,255,0.45)');
    return { map: finalizeColor(canvas), bumpMap: finalizeBump(bumpCanvas) };
  }

  if (moonId === 'titania') {
    const rand = seededRand(707);
    ctx.fillStyle = '#a9a6a4';
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 28; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 18 + rand() * 44;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, rand() > 0.5 ? 'rgba(130,126,124,0.45)' : 'rgba(190,188,186,0.42)');
      g.addColorStop(1, 'rgba(169,166,164,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Fault canyons (Messina Chasma)
    for (let i = 0; i < 18; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const a = rand() * Math.PI;
      const len = 45 + rand() * 120;
      ctx.strokeStyle = 'rgba(84, 80, 78, 0.48)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.stroke();
    }
    drawCraters(ctx, bumpCtx, w, h, rand, 95, 1.5, 7, 0.25, 'rgba(218,215,212,0.35)');
    return { map: finalizeColor(canvas), bumpMap: finalizeBump(bumpCanvas) };
  }

  if (moonId === 'triton') {
    const rand = seededRand(808);
    // Mottled pinkish-beige icy crust + slate northern cap
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#9aa2ab');
    grad.addColorStop(0.55, '#c7b8b0');
    grad.addColorStop(1.0, '#d8c6bc');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 65; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 8 + rand() * 26;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, rand() > 0.45 ? 'rgba(182,158,148,0.42)' : 'rgba(128,136,146,0.36)');
      g.addColorStop(1, 'rgba(199,184,176,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Dark nitrogen geyser plumes streaking southward
    for (let i = 0; i < 32; i++) {
      const x = rand() * w;
      const y = h * 0.62 + rand() * h * 0.28;
      ctx.strokeStyle = 'rgba(72, 62, 58, 0.55)';
      ctx.lineWidth = 1.6 + rand() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 12 + rand() * 18, y + 8 + rand() * 10);
      ctx.stroke();
    }
    drawCraters(ctx, bumpCtx, w, h, rand, 65, 1.2, 5, 0.16, 'rgba(232,226,220,0.3)');
    return { map: finalizeColor(canvas), bumpMap: finalizeBump(bumpCanvas) };
  }

  return null;
}
