// screenshot.js — high-resolution PNG export (top-down or the current 3D view),
// with G-Force branding and the season title drawn on top.

let logoImg = null;
export function loadLogo(url) {
  return new Promise(res => {
    const img = new Image();
    img.onload = () => { logoImg = img; res(img); };
    img.onerror = () => res(null);
    img.src = url;
  });
}

// Draw branding onto a 2D context of size w x h.
export function drawBranding(ctx, w, h, seasonTitle, extra = '') {
  const s = Math.max(0.6, h / 1080);
  const pad = 24 * s;
  ctx.save();
  const bh = 74 * s;
  const grad = ctx.createLinearGradient(0, h - bh * 1.6, 0, h);
  grad.addColorStop(0, 'rgba(0,0,0,0)'); grad.addColorStop(1, 'rgba(0,0,0,0.75)');
  ctx.fillStyle = grad; ctx.fillRect(0, h - bh * 1.6, w, bh * 1.6);
  const ls = 58 * s;
  if (logoImg) ctx.drawImage(logoImg, pad, h - pad - ls, ls, ls); // square logo, never stretched
  ctx.fillStyle = '#fff';
  ctx.font = `${30 * s}px Anton, Impact, sans-serif`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('G-FORCE #19013 · FTC SIMULATOR', pad + ls + 14 * s, h - pad - 30 * s);
  ctx.fillStyle = '#d4ff1a';
  ctx.font = `600 ${20 * s}px "Space Grotesk", system-ui, sans-serif`;
  ctx.fillText(seasonTitle + (extra ? '  ·  ' + extra : ''), pad + ls + 14 * s, h - pad - 4 * s);
  ctx.restore();
}

// Render one frame at a larger size and download it.
export async function takeScreenshot({ renderer, scene, camera, rig, seasonTitle, fileBase, scale = 2, view = '3d', extra }) {
  const canvas = renderer.domElement;
  const oldPR = renderer.getPixelRatio();
  const w = canvas.clientWidth, h = canvas.clientHeight;
  // Target roughly 4K on the long edge, capped by the GPU's max texture size.
  const maxTex = renderer.capabilities.maxTextureSize || 4096;
  const target = Math.min(maxTex, 3840);
  const pr = Math.max(1, Math.min(target / Math.max(w, h), scale * 2));
  let cam = camera;
  const prevMode = rig.mode;
  if (view === 'top') { rig.setMode('top'); rig.updateOrtho(); cam = rig.ortho; }
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  renderer.render(scene, cam);
  const out = document.createElement('canvas');
  out.width = canvas.width; out.height = canvas.height;
  const ctx = out.getContext('2d');
  ctx.drawImage(canvas, 0, 0);
  renderer.setPixelRatio(oldPR);
  renderer.setSize(w, h, false);
  if (view === 'top') rig.setMode(prevMode);
  drawBranding(ctx, out.width, out.height, seasonTitle, extra || (view === 'top' ? 'Top-down view' : '3D view'));
  const blob = await new Promise(res => out.toBlob(res, 'image/png'));
  if (!blob) throw new Error('This browser could not create the PNG.');
  download(blob, `${fileBase}-${view}-${stamp()}.png`);
  return { width: out.width, height: out.height };
}

export function stamp() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
