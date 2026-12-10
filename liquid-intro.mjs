import { clamp, getGlassEngine, mixRgb, SPRINGS, stepSpring, surfaceColorOf } from './vendor/liquid-glass/engine.mjs';
import { drawDom } from './vendor/liquid-glass/dom-snapshot.mjs';
import { leanPage } from './vendor/liquid-glass/glass-gather.mjs';
import {
  COVER_ZONE, defaultStyle, duration, makeParticles, newFront, particleAt, rimLumps, smooth, waveFront,
} from './vendor/liquid-glass/glass-wave-model.mjs';
import { WaveRenderer } from './vendor/liquid-glass/glass-wave-renderer.mjs';

const entry = document.getElementById('entry-scene');
const button = document.getElementById('start-experience');
const intro = document.getElementById('intro-scene');
const video = document.getElementById('intro-video');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const skipped = (element) => element === intro || element.hasAttribute('data-glass-skip');
const frame = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
let gathering;
let warmWave;

function installButtonGlass() {
  const engine = getGlassEngine();
  if (!engine) return;
  const canvas = frame(2, 2);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.className = 'entry-glass-surface';
  // Inline, not only in styles.css: the engine sizes this canvas from the button's box,
  // so if it ever lands in the button's grid flow (e.g. a stale cached stylesheet) the
  // button grows, the canvas follows, and the loop never settles.
  canvas.style.cssText = 'position:absolute;z-index:0;pointer-events:none;margin:0';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.setAttribute('data-glass-skip', '');
  button.prepend(canvas);

  const hover = { x: 0, v: 0 };
  const padding = 16;
  let hovering = false;
  const redraw = () => { view.dirty = true; engine.wake(); };
  const view = {
    canvas, ctx, button: true, dirty: true, visible: true,
    step(dt, still) {
      return stepSpring(hover, hovering && !still && !button.disabled ? 1 : 0, SPRINGS.hoverX, dt);
    },
    lens() {
      const width = button.offsetWidth;
      const height = button.offsetHeight;
      if (!width || !height) return null;
      const dark = document.documentElement.dataset.theme === 'dark';
      const unit = height / 120;
      const swell = 1 + hover.x * 0.028;
      const surface = engine.resolveColor(surfaceColorOf(button.parentElement)).slice(0, 3);
      return {
        left: -padding, top: -padding, width: width + padding * 2, height: height + padding * 2,
        cx: width / 2 + padding, cy: height / 2 + padding,
        hx: (width / 2 - 1) * swell, hy: (height / 2 - 1) * swell, radius: (height / 2 - 1) * swell, bodyX: 0,
        unit, bevel: 38, shadow: dark ? 0.23 : 0.14, shadowSoftness: 16, shadowOffset: 7,
        strength: 1, color: dark ? [0.12, 0.24, 0.34] : [0.87, 0.96, 1],
        surface, edgeClear: 0.76, borderAlpha: dark ? 0.66 : 0.78, borderWidth: 1,
        refraction: {
          paint(back) {
            const box = button.getBoundingClientRect();
            const left = box.left - padding;
            const top = box.top - padding;
            const w = width + padding * 2;
            const h = height + padding * 2;
            back.fillStyle = surfaceColorOf(button.parentElement);
            back.fillRect(0, 0, w, h);
            drawDom(back, entry, {
              origin: { left, top },
              region: { left, top, right: left + w, bottom: top + h },
              skip: (element) => element === button || skipped(element),
            });
          },
          refract: 0, magnify: 0, dispersion: 0, blurCenter: 0, blurEdge: 0,
          frost: dark ? 0.13 : 0.12, blur: 1.3, blurMix: 0.4,
          bezel: { depth: height * 0.31, bend: height * (0.49 + hover.x * 0.1), zoom: 1.08, split: 0.22, shine: 0.9 },
        },
      };
    },
    drawn() { if (button.dataset.liquidGlass !== 'webgl') button.dataset.liquidGlass = 'webgl'; },
    lost() { delete button.dataset.liquidGlass; canvas.remove(); },
  };
  button.addEventListener('pointerenter', () => { hovering = true; engine.wake(); });
  button.addEventListener('pointerleave', () => { hovering = false; engine.wake(); });
  for (const event of ['focus', 'blur', 'animationend']) button.addEventListener(event, redraw);
  new ResizeObserver(redraw).observe(button);
  new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  new MutationObserver(() => {
    view.visible = entry.getAttribute('aria-hidden') !== 'true';
    canvas.hidden = !view.visible;
    redraw();
  }).observe(entry, { attributes: true, attributeFilter: ['aria-hidden'] });
  engine.add(view);
}

function makeWave() {
  const canvas = frame(2, 2);
  const renderer = new WaveRenderer(canvas, { alpha: true });
  if (!renderer.ok) return null;
  canvas.className = 'entry-wave-surface';
  canvas.style.cssText = 'position:fixed;inset:0;z-index:2147483000;width:100%;height:100%;pointer-events:none;margin:0';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.setAttribute('data-glass-skip', '');
  canvas.dataset.introLiquidWave = 'webgl';
  return { canvas, renderer };
}

function releaseGather() {
  if (!gathering) return;
  cancelAnimationFrame(gathering.frameId);
  gathering.field?.end();
  gathering = undefined;
}

// The lean builds over `ramp` ms (the loading pause) and then holds until reveal() takes over.
function beginGather(point, ramp = 650) {
  if (reduced.matches || document.hidden) return;
  try {
    const field = leanPage(point, { keep: button, skip: skipped, span: Math.min(innerHeight * 0.93, 680) });
    if (!field) return;
    const start = performance.now();
    gathering = { field, level: 0, frameId: 0 };
    function step(now) {
      if (gathering?.field !== field || !field.canvas.isConnected) return;
      const t = clamp((now - start) / Math.max(ramp, 1));
      gathering.level = 1.05 * smooth(0, 1, t);
      field.lean(gathering.level, 0.62 * t);
      if (t < 1) gathering.frameId = requestAnimationFrame(step);
    }
    gathering.frameId = requestAnimationFrame(step);
  } catch {
    releaseGather();
  }
}

// Sweep's default cosine palette from Liquid Glass UI (MIT, Bilal Abdullah Gürşen).
const sweepPalette = (() => {
  const a = [0.3868, 0.4775, 0.9051], b = [0.3987, 0.2431, 0.0931];
  const d = [0.4333, 0.0268, 0.7671];
  const at = (t) => a.map((level, i) => clamp(level + b[i] * Math.cos(2 * Math.PI * (0.5 * t + d[i]))) * 255);
  return { colors: Array.from({ length: 7 }, (_, i) => at(i / 7)),
    ahead: mixRgb(at(0.2), [255, 255, 255], 0.45), behind: mixRgb(at(0.7), [0, 0, 0], 0.3) };
})();

function clipAhead(front, scale, width, height, left = 0, top = 0) {
  const radius = (front.radius - COVER_ZONE) * scale;
  if (radius <= 0) return '';
  const x = front.ox * scale - left;
  const y = front.oy * scale - top;
  const points = [[-2 - left, -2 - top], [width + 2 - left, -2 - top],
    [width + 2 - left, height + 2 - top], [-2 - left, height + 2 - top], [-2 - left, -2 - top]];
  for (let i = 0; i <= 56; i++) {
    const angle = i * 2 * Math.PI / 56;
    points.push([x + Math.cos(angle) * radius, y + Math.sin(angle) * radius]);
  }
  return `polygon(evenodd, ${points.map(([px, py]) => `${px.toFixed(1)}px ${py.toFixed(1)}px`).join(', ')})`;
}

function reveal(point, finished) {
  const width = innerWidth;
  const height = innerHeight;
  const lead = gathering;
  const wave = warmWave && !warmWave.renderer.lost ? warmWave : makeWave();
  warmWave = undefined;
  if (!wave) { releaseGather(); return null; }
  const { canvas, renderer } = wave;
  const scale = clamp(Math.sqrt(width * height / (393 * 852)), 0.6, 2.2);
  const viewWidth = width / scale;
  const viewHeight = height / scale;
  const density = Math.min(devicePixelRatio || 1, 1.08, Math.sqrt(620000 / (width * height)));
  canvas.width = Math.ceil(width * density);
  canvas.height = Math.ceil(height * density);
  const oldScreen = frame(canvas.width, canvas.height);
  const film = frame(canvas.width, canvas.height);
  const old = oldScreen.getContext('2d');
  const next = film.getContext('2d');
  const style = Object.assign(defaultStyle('center'), {
    anticipation: 0, pull: 0, inhale: 0, gatherGlow: 0, gatherDots: 0,
    cornerRadius: 0, palette: sweepPalette,
  });
  style.hairlineWidth /= Math.sqrt(scale);
  style.particleSize /= Math.sqrt(scale);
  const source = { x: point.x / scale - 29, y: point.y / scale - 29, w: 58, h: 58 };
  const front = newFront();
  const particles = makeParticles(style);
  const dots = { data: new Float32Array(particles.length * 3), count: 0 };
  const spot = { x: 0, y: 0, a: 0 };
  const total = duration(style);
  const playbackSpan = Math.min(total, 2.9);
  const beganAt = video.currentTime;
  let lastFrame = -1;
  let lastFilmFrame = -1;
  let request = 0;
  let stopped = false;
  let entryCleared = false;

  function filmTexture() {
    const frameIndex = Math.floor(video.currentTime * 15);
    if (frameIndex === lastFilmFrame) return;
    const zoom = Math.max(film.width / video.videoWidth, film.height / video.videoHeight);
    const w = video.videoWidth * zoom;
    const h = video.videoHeight * zoom;
    next.drawImage(video, (film.width - w) / 2, (film.height - h) / 2, w, h);
    renderer.setScreen(film, viewWidth, viewHeight, style.blur, 'revealed');
    lastFilmFrame = frameIndex;
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    window.removeEventListener('pagehide', stop);
    cancelAnimationFrame(request);
    releaseGather();
    canvas.remove();
    entry.style.clipPath = '';
    if (!renderer.lost) renderer.dispose();
  }

  function finish() {
    stop();
    finished();
  }

  try {
    old.setTransform(density, 0, 0, density, 0, 0);
    old.fillStyle = surfaceColorOf(entry);
    old.fillRect(0, 0, width, height);
    drawDom(old, entry, { origin: { left: 0, top: 0 }, region: { left: 0, top: 0, right: width, bottom: height }, skip: skipped });
    renderer.setScreen(oldScreen, viewWidth, viewHeight, style.blur);
    filmTexture();
  } catch {
    stop();
    return null;
  }
  if (lead) {
    cancelAnimationFrame(lead.frameId);
    lead.field.still();
  }
  document.body.append(canvas);

  function render() {
    if (stopped) return;
    if (renderer.lost || innerWidth !== width || innerHeight !== height) { finish(); return; }
    const elapsed = Math.max(0, video.currentTime - beganAt);
    if (elapsed >= playbackSpan) { finish(); return; }
    const tick = Math.floor(video.currentTime * 60);
    if (tick !== lastFrame) {
      lastFrame = tick;
      try {
        const progress = clamp(elapsed / playbackSpan);
        waveFront(progress, source, viewWidth, viewHeight, style, null, front);
        if (!entryCleared && front.hasCleared) {
          entryCleared = true;
          entry.style.clipPath = 'inset(100%)';
          renderer.clearScreen('content');
          renderer.clearScreen('revealed');
        } else if (!entryCleared) {
          entry.style.clipPath = clipAhead(front, scale, width, height);
        }

        if (lead?.field.canvas.isConnected && elapsed < 0.24) {
          const level = lead.level * (1 - elapsed / 0.24) ** 2;
          const box = lead.field.canvas.getBoundingClientRect();
          lead.field.canvas.style.clipPath = clipAhead(front, scale, width, height, box.left, box.top);
          lead.field.lean(level, level);
        } else if (gathering) releaseGather();

        if (!entryCleared) filmTexture();
        dots.count = 0;
        for (const particle of particles) {
          particleAt(particle, front, source, style, spot);
          if (spot.a <= 0.002) continue;
          const offset = dots.count++ * 3;
          dots.data.set([spot.x, spot.y, Math.floor(particle.size * 10) + Math.min(spot.a, 0.999)], offset);
        }
        renderer.render(front, style, rimLumps(progress * total, viewWidth, viewHeight, 0, style.rimPulse), dots, {
          floor: 0, round: true, gain: entryCleared ? 0 : 1, release: COVER_ZONE + style.swell + 12,
        });
      } catch {
        finish();
        return;
      }
    }
    request = requestAnimationFrame(render);
  }
  window.addEventListener('pagehide', stop, { once: true });
  request = requestAnimationFrame(render);
  return stop;
}

window.openingLiquidGlass = { beginGather, releaseGather, reveal };
if (!reduced.matches) {
  try { installButtonGlass(); } catch {}
  const warm = () => {
    if (document.body.dataset.scene !== 'entry' || reduced.matches) return;
    try { warmWave = makeWave(); } catch {}
  };
  if (window.requestIdleCallback) window.requestIdleCallback(warm, { timeout: 1400 });
  else setTimeout(warm, 350);
}
