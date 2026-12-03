/* =========================================================
 * IIC 学生会工作台 · 视效组件（原生 JS，无依赖）
 * 1) mountTechText  —— 开场大字（移植自 React Bits TechText，canvas 渲染）
 * 2) mountFolder    —— 模块导航文件夹（移植自 React Bits FolderFloat，去物理引擎）
 * 3) springCheckHtml —— 待办完成弹性勾选（移植自 React Bits SpringCheck，CSS 动画）
 * ========================================================= */

/* ------------------------------------------------------------------
 * 1) TechText：开场大字
 * 字号会自动缩放至容器宽度 90% 以内，保证任何窗口下都足够大。
 * ------------------------------------------------------------------ */

const TT_LABEL_FONT = '10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const TT_SPRING = 320;
const TT_KICK_DECAY = 0.62;

const ttApproach = (cur, target, dt, seconds) => cur + (target - cur) * (1 - Math.exp(-dt / seconds));
const ttClamp01 = (v) => Math.min(1, Math.max(0, Number(v) || 0));
const ttSmooth = (e0, e1, v) => {
  const t = ttClamp01((v - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const ttNoise = (...vals) => {
  let h = 2166136261;
  for (const v of vals) {
    h = Math.imul(h ^ (v | 0), 16777619);
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    h ^= h >>> 15;
  }
  return (h >>> 0) / 4294967296;
};
const ttSigned = (v) => (v > 0 ? `+${v}` : v < 0 ? `\u2212${-v}` : '0');

function mountTechText(container, opts = {}) {
  const s = {
    text: 'IIC Student Union',
    fontWeight: 600,
    fontSize: 150,
    letterSpacing: -0.05,
    color: 'currentColor',
    accentColor: 'currentColor',
    reach: 200,
    softness: 0.7,
    dashLength: 4,
    dashGap: 2,
    strokeWidth: 1.5,
    specks: 15,
    labels: true,
    draggable: true,
    bounce: 0.4,
    sweep: true,
    speed: 1,
    clickKick: true,
    ...opts,
  };

  const canvas = document.createElement('canvas');
  canvas.className = 'tech-text-canvas';
  container.textContent = '';
  container.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const scratch = document.createElement('canvas');
  const scratchCtx = scratch.getContext('2d');
  if (!ctx || !scratchCtx) return;

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  let width = 1;
  let height = 1;
  let dpr = 1;
  let raf = 0;
  let last = performance.now();
  let alive = true;
  let layoutKey = '';
  let requestedFont = '';
  let word = null;
  let glyphs = [];
  let clock = 0;
  let pulse = 0;
  let placed = false;
  let dragging = -1;
  let cursor = '';
  let fontsReady = !document.fonts;
  const kicks = [];
  const press = { x: 0, y: 0, time: 0, index: -1 };
  const pointer = { x: 0, y: 0, inside: false };
  const grab = { x: 0, y: 0 };
  const lens = { x: 0, y: 0 };
  const frame = { x1: 0, y1: 0, x2: 0, y2: 0, alpha: 0, index: -1 };

  const refreshFonts = () => {
    layoutKey = '';
    wake();
  };

  const family = () => getComputedStyle(container).fontFamily || 'sans-serif';
  const fontFor = (size) => `${s.fontWeight} ${size}px ${family()}`;

  const pickColor = (value) => {
    if (!value || /^(currentcolor|inherit)$/i.test(String(value).trim())) {
      return getComputedStyle(container).color || '#000000';
    }
    return value;
  };

  const setFont = (target, size) => {
    target.font = fontFor(size);
    if ('letterSpacing' in target) target.letterSpacing = `${s.letterSpacing * size}px`;
    target.textAlign = 'left';
    target.textBaseline = 'alphabetic';
  };

  const sprite = (glyph, stroke, ink) => {
    const pad = Math.ceil(s.strokeWidth * 2 + 4);
    const left = glyph.box.x1 - pad;
    const top = glyph.box.y1 - pad;
    const w = glyph.box.x2 - glyph.box.x1 + pad * 2;
    const h = glyph.box.y2 - glyph.box.y1 + pad * 2;
    const image = document.createElement('canvas');
    image.width = Math.max(1, Math.ceil(w * dpr));
    image.height = Math.max(1, Math.ceil(h * dpr));
    const c = image.getContext('2d');
    if (!c) return { image, left, top };
    c.setTransform(dpr, 0, 0, dpr, -left * dpr, -top * dpr);
    setFont(c, word.size);
    if (stroke) {
      c.lineJoin = 'round';
      c.lineWidth = s.strokeWidth * 2;
      c.lineCap = 'butt';
      c.strokeStyle = ink;
      c.setLineDash([Math.max(1, s.dashLength), Math.max(1, s.dashGap)]);
      c.strokeText(glyph.char, glyph.x, word.baseline);
      c.setLineDash([]);
      c.globalCompositeOperation = 'destination-out';
      c.fillStyle = '#000000';
      c.fillText(glyph.char, glyph.x, word.baseline);
      c.globalCompositeOperation = 'source-over';
    } else {
      c.fillStyle = ink;
      c.fillText(glyph.char, glyph.x, word.baseline);
    }
    return { image, left, top };
  };

  const ensureLayout = (ink) => {
    const key = [s.text, family(), s.fontWeight, s.fontSize, s.letterSpacing, ink, width, height, dpr].join('|');
    if (key === layoutKey && word) return word;
    layoutKey = key;
    const wanted = fontFor(64);
    if (document.fonts && wanted !== requestedFont) {
      requestedFont = wanted;
      document.fonts.load(wanted, s.text).then(refreshFonts, refreshFonts);
    }

    const probe = scratchCtx;
    setFont(probe, s.fontSize);
    let m = probe.measureText(s.text);
    /* 关键：字号收缩到容器宽度 90% / 高度 66% 以内 —— 标题永远撑满、足够大 */
    const fit = Math.min(
      1,
      (width * 0.9) / Math.max(m.actualBoundingBoxLeft + m.actualBoundingBoxRight, 1),
      (height * 0.66) / Math.max(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent, 1)
    );
    const size = s.fontSize * fit;
    setFont(probe, size);
    m = probe.measureText(s.text);
    const inkWidth = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    const inkHeight = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    const x = (width - inkWidth) / 2 + m.actualBoundingBoxLeft;
    const baseline = (height - inkHeight) / 2 + m.actualBoundingBoxAscent;

    word = { size, baseline };

    const chars = Array.from(s.text);
    const previous = glyphs;
    glyphs = [];
    let prefix = '';
    chars.forEach((char, i) => {
      prefix += char;
      const own = probe.measureText(char);
      const gx = x + probe.measureText(prefix).width - own.width;
      if (!char.trim()) return;
      const base = {
        char,
        x: gx,
        box: {
          x1: gx - own.actualBoundingBoxLeft,
          y1: baseline - own.actualBoundingBoxAscent,
          x2: gx + own.actualBoundingBoxRight,
          y2: baseline + own.actualBoundingBoxDescent,
        },
      };
      const kept = previous[glyphs.length];
      glyphs.push({
        ...base,
        offset: kept?.char === char ? kept.offset : { x: 0, y: 0 },
        velocity: { x: 0, y: 0 },
        outline: 0,
        index: i,
        fill: sprite(base, false, ink),
        dashes: sprite(base, true, ink),
      });
    });
    dragging = -1;
    frame.index = -1;
    return word;
  };

  const glyphAt = (x, y) => {
    if (!word || y < word.baseline - word.size * 1.3 || y > word.baseline + word.size * 0.5) return -1;
    let best = -1;
    let bestDistance = Infinity;
    glyphs.forEach((glyph, i) => {
      const x1 = glyph.box.x1 + glyph.offset.x;
      const x2 = glyph.box.x2 + glyph.offset.x;
      const d = x < x1 ? x1 - x : x > x2 ? x - x2 : 0;
      if (d < bestDistance) {
        bestDistance = d;
        best = i;
      }
    });
    return bestDistance < 28 ? best : -1;
  };

  const blit = (target, art, dx, dy, originX, originY) => {
    target.drawImage(
      art.image,
      Math.round((art.left + dx) * dpr - originX),
      Math.round((art.top + dy) * dpr - originY)
    );
  };

  const crisp = (value) => (Math.round(value * dpr) + 0.5) / dpr;

  const perimeterPoint = (distance, w, h) => {
    const total = 2 * (w + h);
    let d = ((distance % total) + total) % total;
    if (d < w) return [frame.x1 + d, frame.y1, 0, -1];
    d -= w;
    if (d < h) return [frame.x2, frame.y1 + d, 1, 0];
    d -= h;
    if (d < w) return [frame.x2 - d, frame.y2, 0, 1];
    d -= w;
    return [frame.x1, frame.y2 - d, -1, 0];
  };

  const drawSpecks = (accent, alpha) => {
    const w = frame.x2 - frame.x1;
    const h = frame.y2 - frame.y1;
    if (w < 2 || h < 2) return;
    const perimeter = 2 * (w + h);
    const seed = frame.index + 1;
    const grid = 3;
    ctx.fillStyle = accent;
    ctx.strokeStyle = accent;

    for (let k = 0; k < s.specks; k++) {
      const period = 0.5 + ttNoise(seed, k, 11) * 1.2;
      const t = pulse / period + ttNoise(seed, k, 17);
      const cycle = Math.floor(t);
      const life = t - cycle;
      if (life > 0.7) continue;
      const [px, py, nx, ny] = perimeterPoint(ttNoise(seed, k, cycle) * perimeter, w, h);
      const pick = ttNoise(seed, k, cycle, 2);
      const size = pick < 0.46 ? 2 : pick < 0.7 ? 3 : pick < 0.84 ? 5 : pick < 0.94 ? 8 : 11;
      const large = size >= 8;
      const out = (large ? 9 : 4) + Math.floor(ttNoise(seed, k, cycle, 1) * 5) * grid;
      const x = frame.x1 + Math.round((px + nx * out - frame.x1) / grid) * grid;
      const y = frame.y1 + Math.round((py + ny * out - frame.y1) / grid) * grid;
      const tone = ttNoise(seed, k, cycle, 3);
      const blink = life < 0.06 || (life > 0.32 && life < 0.36) ? 0.35 : 1;
      const alpha2 = alpha * (large ? 0.3 + 0.4 * tone : 0.3 + 0.6 * tone) * blink;
      const left = Math.round(x - size / 2);
      const top = Math.round(y - size / 2);
      ctx.globalAlpha = alpha2;
      if (tone < 0.26 || (large && tone < 0.78)) {
        ctx.strokeRect(left + 0.5, top + 0.5, size, size);
        if (large && tone > 0.5) ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2);
      } else {
        ctx.fillRect(left, top, size, size);
      }
    }

    for (let j = 0; j < 2; j++) {
      const head = (pulse * 0.42 * s.speed + j * 0.5) * perimeter;
      for (let i = 0; i < 4; i++) {
        const [x, y] = perimeterPoint(head - i * 6, w, h);
        const size = i === 0 ? 3 : 2;
        ctx.globalAlpha = alpha * [0.95, 0.55, 0.32, 0.16][i];
        ctx.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size);
      }
    }
    ctx.globalAlpha = 1;
  };

  const drawFrame = (accent) => {
    const glyph = glyphs[frame.index];
    if (!glyph || frame.alpha < 0.01) return;
    const a = frame.alpha;
    const x1 = crisp(frame.x1);
    const y1 = crisp(frame.y1);
    const x2 = crisp(frame.x2);
    const y2 = crisp(frame.y2);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = accent;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1;

    const moved = Math.hypot(glyph.offset.x, glyph.offset.y);
    if (moved > 1) {
      const hx = (glyph.box.x1 + glyph.box.x2) / 2;
      const hy = (glyph.box.y1 + glyph.box.y2) / 2;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(hx + glyph.offset.x, hy + glyph.offset.y);
      ctx.setLineDash([3, 4]);
      ctx.globalAlpha = 0.45 * a;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.rect(Math.round(hx) - 2, Math.round(hy) - 2, 4, 4);
      ctx.globalAlpha = 0.7 * a;
      ctx.fill();
    }

    ctx.beginPath();
    ctx.rect(x1, y1, x2 - x1, y2 - y1);
    ctx.globalAlpha = 0.5 * a;
    ctx.stroke();

    ctx.beginPath();
    for (const [cx, cy] of [
      [x1, y1],
      [x2, y1],
      [x2, y2],
      [x1, y2],
    ]) {
      ctx.rect(Math.round(cx) - 2, Math.round(cy) - 2, 5, 5);
    }
    ctx.globalAlpha = 0.95 * a;
    ctx.fill();
    ctx.globalAlpha = 1;

    if (s.specks > 0) drawSpecks(accent, a);

    if (!s.labels) return;
    ctx.font = TT_LABEL_FONT;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.62 * a;
    const label =
      moved > 1
        ? `${ttSigned(Math.round(glyph.offset.x))}, ${ttSigned(Math.round(-glyph.offset.y))}`
        : `${glyph.char}  ${Math.round(glyph.box.x2 - glyph.box.x1)} \u00d7 ${Math.round(glyph.box.y2 - glyph.box.y1)}`;
    ctx.fillText(label, Math.round(frame.x1), Math.round(frame.y1) - 7);
    ctx.globalAlpha = 1;
  };

  const kick = (index) => {
    const strength = (word ? word.size : 120) * 11;
    kicks.push({ index, at: pulse, velocity: strength });
    for (let d = 1; d < glyphs.length; d++) {
      const velocity = strength * Math.pow(TT_KICK_DECAY, d);
      if (velocity < 30) break;
      for (const j of [index - d, index + d]) {
        if (j >= 0 && j < glyphs.length) kicks.push({ index: j, at: pulse + d * 0.055, velocity });
      }
    }
    wake();
  };

  const tick = (now) => {
    raf = 0;
    if (!alive) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    const ink = pickColor(s.color);
    const accent = pickColor(s.accentColor);
    const view = ensureLayout(ink);
    const damping = 2 * Math.sqrt(TT_SPRING) * (1 - ttClamp01(s.bounce) * 0.96);

    const sweeping = s.sweep && !reducedMotion && !pointer.inside && dragging < 0;
    if (sweeping) clock += dt * s.speed;
    pulse += dt;
    let targetX = pointer.x;
    let targetY = pointer.y;
    if (sweeping) {
      targetX = view.left + (view.right - view.left) * (0.5 - 0.5 * Math.cos(clock * 0.45));
      targetY = view.top + (view.bottom - view.top) * (0.45 + 0.1 * Math.sin(clock * 0.8));
    }
    const active = pointer.inside || sweeping || dragging >= 0;
    if (active && !placed) {
      lens.x = targetX;
      lens.y = targetY;
    }
    if (active) {
      const lag = pointer.inside ? 0.05 : 0.22;
      lens.x = ttApproach(lens.x, targetX, dt, lag);
      lens.y = ttApproach(lens.y, targetY, dt, lag);
    }
    placed = active;

    for (let k = kicks.length - 1; k >= 0; k--) {
      if (kicks[k].at > pulse) continue;
      const glyph = glyphs[kicks[k].index];
      if (glyph) glyph.velocity.y -= kicks[k].velocity;
      kicks.splice(k, 1);
    }

    let moving = false;
    glyphs.forEach((glyph, i) => {
      if (i === dragging) {
        glyph.offset.x = ttApproach(glyph.offset.x, pointer.x - grab.x, dt, 0.03);
        glyph.offset.y = ttApproach(glyph.offset.y, pointer.y - grab.y, dt, 0.03);
        glyph.velocity.x = 0;
        glyph.velocity.y = 0;
        moving = true;
        return;
      }
      const { offset, velocity } = glyph;
      if (Math.abs(offset.x) < 0.05 && Math.abs(offset.y) < 0.05 && Math.hypot(velocity.x, velocity.y) < 0.5) {
        offset.x = 0;
        offset.y = 0;
        velocity.x = 0;
        velocity.y = 0;
        return;
      }
      velocity.x += (-TT_SPRING * offset.x - damping * velocity.x) * dt;
      velocity.y += (-TT_SPRING * offset.y - damping * velocity.y) * dt;
      offset.x += velocity.x * dt;
      offset.y += velocity.y * dt;
      moving = true;
    });

    const focus = dragging >= 0 ? dragging : active ? glyphAt(lens.x, lens.y) : -1;
    if (focus >= 0) {
      const glyph = glyphs[focus];
      const bx1 = glyph.box.x1 + glyph.offset.x - 6;
      const by1 = glyph.box.y1 + glyph.offset.y - 6;
      const bx2 = glyph.box.x2 + glyph.offset.x + 6;
      const by2 = glyph.box.y2 + glyph.offset.y + 6;
      if (frame.index < 0 || frame.alpha < 0.02) {
        frame.x1 = bx1;
        frame.y1 = by1;
        frame.x2 = bx2;
        frame.y2 = by2;
      }
      const glide = focus === dragging ? 0.02 : 0.08;
      frame.x1 = ttApproach(frame.x1, bx1, dt, glide);
      frame.y1 = ttApproach(frame.y1, by1, dt, glide);
      frame.x2 = ttApproach(frame.x2, bx2, dt, glide);
      frame.y2 = ttApproach(frame.y2, by2, dt, glide);
      frame.index = focus;
    }
    frame.alpha = ttApproach(frame.alpha, focus >= 0 ? 1 : 0, dt, 0.1);

    glyphs.forEach((glyph, i) => {
      const target = s.reveal === false ? 0 : i === focus && i !== dragging ? 1 : 0;
      glyph.outline = ttApproach(glyph.outline, target, dt, 0.09);
      if (Math.abs(glyph.outline - target) > 0.002) moving = true;
      else glyph.outline = target;
    });

    const hovering = focus >= 0 && pointer.inside;
    const nextCursor =
      dragging >= 0 ? 'grabbing' : hovering && s.draggable ? 'grab' : hovering && s.clickKick ? 'pointer' : '';
    if (nextCursor !== cursor) {
      cursor = nextCursor;
      container.style.cursor = nextCursor;
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const glyph of glyphs) {
      const moved = Math.hypot(glyph.offset.x, glyph.offset.y);
      if (moved > 1) {
        ctx.globalAlpha = Math.min(1, moved / 24) * 0.55;
        blit(ctx, glyph.dashes, 0, 0, 0, 0);
        ctx.globalAlpha = 1;
      }
    }
    glyphs.forEach((glyph) => {
      if (glyph.outline < 0.999) {
        ctx.globalAlpha = 1 - glyph.outline;
        blit(ctx, glyph.fill, glyph.offset.x, glyph.offset.y, 0, 0);
      }
      if (glyph.outline > 0.001) {
        ctx.globalAlpha = glyph.outline;
        blit(ctx, glyph.dashes, glyph.offset.x, glyph.offset.y, 0, 0);
      }
      ctx.globalAlpha = 1;
    });
    drawFrame(accent);

    if ((active || moving || kicks.length > 0 || (frame.alpha > 0.01 && frame.alpha < 0.99)) && alive) {
      raf = requestAnimationFrame(tick);
    }
  };

  const wake = () => {
    if (raf || !alive) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  };

  const resize = () => {
    width = Math.max(1, container.clientWidth);
    height = Math.max(1, container.clientHeight);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    layoutKey = '';
    wake();
  };

  const locate = (e) => {
    const rect = container.getBoundingClientRect();
    pointer.x = e.clientX - rect.left;
    pointer.y = e.clientY - rect.top;
  };
  const onMove = (e) => {
    locate(e);
    pointer.inside = true;
    wake();
  };
  const onLeave = () => {
    if (dragging >= 0) return;
    pointer.inside = false;
    wake();
  };
  const onDown = (e) => {
    locate(e);
    pointer.inside = true;
    const primary = e.pointerType !== 'mouse' || e.button === 0;
    const index = primary ? glyphAt(pointer.x, pointer.y) : -1;
    press.x = pointer.x;
    press.y = pointer.y;
    press.time = performance.now();
    press.index = index;
    if (s.draggable && index >= 0) {
      dragging = index;
      grab.x = pointer.x - glyphs[index].offset.x;
      grab.y = pointer.y - glyphs[index].offset.y;
      container.setPointerCapture?.(e.pointerId);
    }
    wake();
  };
  const onUp = (e) => {
    if (dragging >= 0) {
      dragging = -1;
      container.releasePointerCapture?.(e.pointerId);
      const rect = container.getBoundingClientRect();
      pointer.inside = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
    }
    if (
      e.type === 'pointerup' &&
      press.index >= 0 &&
      s.clickKick &&
      !reducedMotion &&
      performance.now() - press.time < 450
    ) {
      const rect = container.getBoundingClientRect();
      if (Math.hypot(e.clientX - rect.left - press.x, e.clientY - rect.top - press.y) < 6) kick(press.index);
    }
    press.index = -1;
    wake();
  };

  container.addEventListener('pointermove', onMove, { passive: true });
  container.addEventListener('pointerenter', onMove, { passive: true });
  container.addEventListener('pointerdown', onDown, { passive: true });
  container.addEventListener('pointerup', onUp, { passive: true });
  container.addEventListener('pointercancel', onUp, { passive: true });
  container.addEventListener('pointerleave', onLeave, { passive: true });

  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(container);
  if (document.fonts) document.fonts.ready.then(refreshFonts, refreshFonts);

  resize();
  if (reducedMotion) {
    /* 静态绘制一帧 */
    const ink = pickColor(s.color);
    ensureLayout(ink);
    glyphs.forEach((glyph) => {
      ctx.globalAlpha = 1;
      blit(ctx, glyph.fill, 0, 0, 0, 0);
    });
  }
  return { kick, resize };
}

/* ------------------------------------------------------------------
 * 2) FolderFloat：模块导航文件夹（点击打开，弹出白色药丸）
 * ------------------------------------------------------------------ */

const FF_PAD = 28;
const FF_CHAR = 7.2;
const FF_GAP = 12;
const FF_ROW = 44;

const ffJitter = (i) => {
  const x = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
  return x - Math.floor(x);
};

function ffLayout(list, spread, lift, tilt, sizes) {
  const rows = [];
  let row = [];
  let width = 0;
  list.forEach((item, i) => {
    const pw = sizes[i]?.w ?? FF_PAD + item.label.length * FF_CHAR;
    if (row.length && width + FF_GAP + pw > spread * 2) {
      rows.push({ items: row, width });
      row = [];
      width = 0;
    }
    row.push({ i, pw });
    width += (row.length > 1 ? FF_GAP : 0) + pw;
  });
  if (row.length) rows.push({ items: row, width });
  const pos = [];
  rows.forEach((r, ri) => {
    let x = -r.width / 2;
    const shift = (ri % 2 ? 1 : -1) * Math.min(16, spread * 0.1);
    r.items.forEach(({ i, pw }) => {
      const j = ffJitter(i);
      pos[i] = { x: x + pw / 2 + shift + (j - 0.5) * 6, y: -lift - ri * FF_ROW - j * 6, r: tilt * (j * 2 - 1) };
      x += pw + FF_GAP;
    });
  });
  return pos;
}

function mountFolder(root, opts = {}) {
  if (root.dataset.mounted) return;
  const o = {
    items: [],
    label: '菜单',
    sublabel: '',
    width: 210,
    height: 140,
    radius: 14,
    spread: 190,
    lift: 28,
    tilt: 8,
    openDuration: 520,
    stagger: 60,
    bounce: 0.3,
    /* 主题色：薄荷蓝文件夹 + 白色药丸黑字 */
    folderColor: '#2dd4bf',
    frontColor: '#5eead4',
    paperColor: '#f2fffc',
    itemColor: '#ffffff',
    itemTextColor: '#04120f',
    labelColor: '#04120f',
    onSelect: null,
    ...opts,
  };
  const list = o.items.map((it) => (typeof it === 'string' ? { label: it, value: it } : it));
  const n = list.length;
  const sub = o.sublabel || `${n} 个部分`;

  root.dataset.mounted = '1';
  root.innerHTML = `
    <div class="folder-float" tabindex="-1"
      style="--ff-w:${o.width}px;--ff-h:${o.height}px;--ff-r:${o.radius}px;--ff-back:${o.folderColor};--ff-front:${o.frontColor};
        --ff-paper:${o.paperColor};--ff-item:${o.itemColor};--ff-item-ink:${o.itemTextColor};--ff-label:${o.labelColor};
        --ff-spread:${o.spread}px;--ff-lift:${o.lift}px;--ff-open:${o.openDuration}ms;
        --ff-close:${Math.round(o.openDuration * 0.6)}ms;--ff-stagger:${o.stagger}ms;--ff-n:${n};
        --ff-spring:cubic-bezier(0.34, ${(1 + o.bounce * 1.9).toFixed(2)}, 0.64, 1);
        --ff-ease-out:cubic-bezier(0.23, 1, 0.32, 1)">
      <div class="folder-float__items">
        ${list
          .map(
            (item, i) =>
              `<button type="button" class="folder-float__item" data-ff-i="${i}" style="--i:${i}" aria-hidden="true" tabindex="-1">
                <span class="folder-float__drift">${esc(item.label)}</span>
              </button>`
          )
          .join('')}
      </div>
      <div class="folder-float__folder">
        <span class="folder-float__back" aria-hidden="true"></span>
        <span class="folder-float__paper" aria-hidden="true"></span>
        <span class="folder-float__front" aria-hidden="true">
          <span class="folder-float__label">${esc(o.label)}</span>
          <span class="folder-float__sub">${esc(sub)}</span>
        </span>
        <button type="button" class="folder-float__trigger" aria-expanded="false" aria-label="${esc(o.label)}，${esc(sub)}"></button>
      </div>
    </div>`;

  const wrap = $('.folder-float', root);
  const pillEls = $$('.folder-float__item', root);
  const trigger = $('.folder-float__trigger', root);

  const measure = () => {
    const sizes = pillEls.map((el) => ({ w: el.offsetWidth || FF_PAD + esc(list[0].label).length * FF_CHAR, h: el.offsetHeight || 34 }));
    const pos = ffLayout(list, o.spread, o.lift, o.tilt, sizes);
    pillEls.forEach((el, i) => {
      if (!pos[i]) return;
      el.style.setProperty('--x', `${pos[i].x.toFixed(1)}px`);
      el.style.setProperty('--y', `${pos[i].y.toFixed(1)}px`);
      el.style.setProperty('--r', `${pos[i].r.toFixed(2)}deg`);
    });
  };
  measure();
  if (document.fonts?.ready) document.fonts.ready.then(measure);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(measure).observe(wrap);

  const setOpen = (next) => {
    if (next) wrap.setAttribute('data-open', '');
    else wrap.removeAttribute('data-open');
    trigger.setAttribute('aria-expanded', String(next));
    pillEls.forEach((el, i) => {
      el.tabIndex = next ? 0 : -1;
      el.setAttribute('aria-hidden', String(!next));
    });
    if (next) measure();
  };
  const isOpen = () => wrap.hasAttribute('data-open');

  const pick = (i) => {
    const el = pillEls[i];
    el.setAttribute('data-pop', '');
    setTimeout(() => el.removeAttribute('data-pop'), 320);
    setTimeout(() => setOpen(false), 180);
    o.onSelect?.(list[i].value, i);
  };

  trigger.addEventListener('click', () => setOpen(!isOpen()));
  pillEls.forEach((el, i) => {
    el.addEventListener('click', () => pick(i));
  });
  document.addEventListener('click', (e) => {
    if (isOpen() && !wrap.contains(e.target)) setOpen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) setOpen(false);
  });
}

/* ------------------------------------------------------------------
 * 3) SpringCheck：待办完成弹性勾选（CSS 动画，配合重渲染）
 * ------------------------------------------------------------------ */

function springCheckHtml({ label, checked, act, dataId, play }) {
  return `<button type="button" role="checkbox" aria-checked="${!!checked}"
    class="spring-check${checked ? ' is-checked' : ''}${play ? ' sc-play' : ''}"
    data-act="${esc(act)}" data-id="${esc(dataId)}">
    <span class="spring-check__press">
      <span class="spring-check__box">
        <span class="spring-check__ring" aria-hidden="true"></span>
        <span class="spring-check__fill" aria-hidden="true"></span>
        <svg class="spring-check__tick" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 12.5 9.5 18 20 6.5" pathLength="1" />
        </svg>
      </span>
    </span>
    <span class="spring-check__label">
      <span class="spring-check__word">${esc(label)}</span>
      <span class="spring-check__rule" aria-hidden="true"></span>
    </span>
  </button>`;
}

/* ------------------------------------------------------------------
 * 4) GradientASCII：ASCII 渐变光背景（移植自 React Bits GradientASCII，WebGL2）
 * ------------------------------------------------------------------ */

const GA_MAX_COLORS = 8;
const GA_MAX_CLICKS = 4;
const GA_MAX_TRAIL = 24;
const GA_CLICK_LIFE = 1.2;
const GA_TRAIL_LIFE = 0.7;
const GA_TRAIL_STEP = 0.015;
const GA_INTRO_SECONDS = 2.4;
const GA_ATLAS_CELL_W = 60;
const GA_ATLAS_CELL_H = 100;
const GA_ATLAS_COLUMNS = 16;
const GA_FONT_SCALE = 0.78;
const GA_DEFAULT_COLORS = ['#1e3fd8', '#f6f8ff', '#a5d8ff', '#38bdf8'];
const GA_DEFAULT_CHARS = ' =+xX0S8#@';
const GA_DEFAULT_FONT = '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const GA_SHAPES = { horizon: 0, pinch: 1, rise: 2, eclipse: 3 };
const GA_CLICK_EFFECTS = { none: 0, wave: 1, burst: 2 };

const GA_VERTEX = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const GA_COMMON = `
float hash12(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
`;

const GA_FIELD = `#version 300 es
precision highp float;
precision highp int;
uniform float uAspect;
uniform float uTime;
uniform int uShape;
uniform vec3 uRamp[8];
uniform int uCount;
uniform float uScale;
uniform float uSoftness;
uniform float uFlow;
uniform vec2 uSeed;
uniform vec4 uTrail[24];
uniform float uRadius;
uniform vec4 uClicks[4];
uniform int uClickEffect;
uniform float uIntro;
uniform float uFrame;
in vec2 vUv;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outAux;
${GA_COMMON}
vec2 hash22(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy) * 2.0 - 1.0;
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(hash22(i), f);
  float b = dot(hash22(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(hash22(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(hash22(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return 0.5 + 0.5 * mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

vec3 labToRgb(vec3 lab) {
  float l = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
  float m = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
  float s = lab.x - 0.0894841775 * lab.y - 1.2914855480 * lab.z;
  l = l * l * l;
  m = m * m * m;
  s = s * s * s;
  return vec3(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  );
}

vec3 encode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

vec3 horizon(vec2 p, float time, out float order) {
  float span = 0.5 * max(uAspect, 1.0);
  float x = p.x / span;
  float arch = -0.17 - 0.2 * x * x + 0.02 * sin(time * 0.6);
  float soft = mix(0.05, 0.22, uSoftness);
  float edge = p.y - arch;
  float rim = 0.38 * smoothstep(-soft, 0.42, edge);
  vec2 sun = vec2(0.08 * sin(time * 0.31) * span, 0.58);
  float spread = length((p - sun) / vec2(0.95 * span, 0.75));
  float sky = mix(0.55, 1.0, smoothstep(0.2, 0.95, spread));
  order = clamp(edge * 1.3, 0.0, 1.0);
  return vec3(rim, sky, smoothstep(0.18, 0.62, edge));
}

vec3 pinch(vec2 p, float time, out float order) {
  float span = 0.5 * max(uAspect, 0.75);
  float x = p.x / span;
  float sway = 0.02 * sin(x * 1.7 + time * 0.55);
  float breathe = 1.0 + 0.06 * sin(time * 0.8);
  float width = (0.13 + 0.22 * x * x) * breathe * mix(0.85, 1.2, uSoftness);
  float y = abs(p.y - sway) / width;
  float t = exp(-pow(y, 2.2)) * (0.42 + 0.58 * exp(-x * x * 1.8));
  order = clamp(abs(p.y - sway) * 2.4 + abs(x) * 0.3, 0.0, 1.0);
  return vec3(t, t, 0.0);
}

vec3 rise(vec2 p, float time, out float order) {
  float wide = max(uAspect, 0.9);
  vec2 center = vec2(0.05 * sin(time * 0.45) * wide, -0.7);
  vec2 radius = vec2(0.82 * wide, 0.64 * (1.0 + 0.04 * sin(time * 0.8)));
  float d = length((p - center) / radius);
  float soft = mix(0.6, 1.15, uSoftness);
  float t = clamp(pow(clamp(1.0 - d, 0.0, 1.0), soft) * 1.35, 0.0, 1.0);
  order = clamp((d - 0.2) * 1.3, 0.0, 1.0);
  return vec3(t, t, 0.0);
}

vec3 eclipse(vec2 p, float time, out float order) {
  float fit = min(1.0, uAspect * 1.25);
  float r = 0.23 * fit * (1.0 + 0.015 * sin(time * 0.9));
  float angle = atan(p.y, p.x);
  float rays = noise(vec2(cos(angle), sin(angle)) * 2.2 + time * 0.08) * 0.8 + 0.6;
  float d = length(p) - r;
  float reach = mix(0.07, 0.15, uSoftness) * rays * fit;
  float t = smoothstep(-0.006, 0.006 + 0.02 * uSoftness, d) * exp(-max(d, 0.0) / reach);
  order = clamp(d * 2.0, 0.0, 1.0);
  return vec3(t, t, 0.0);
}

vec4 tone(float t) {
  float x = smoothstep(0.3, 1.0, t) * float(uCount - 1);
  int index = int(floor(x));
  return vec4(mix(uRamp[index], uRamp[min(index + 1, uCount - 1)], fract(x)), smoothstep(0.0, 0.38, t));
}

void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  float time = uTime;
  vec2 q = p / uScale;
  vec2 warp = vec2(
    noise(q * 1.6 + uSeed + vec2(0.0, time * 0.3)),
    noise(q * 1.6 + uSeed.yx + vec2(4.3, -time * 0.24))
  ) - 0.5;
  q += warp * uFlow * (uShape == 3 ? 0.04 : 0.18);
  float order = 0.0;
  vec3 shape;
  if (uShape == 0) shape = horizon(q, time, order);
  else if (uShape == 1) shape = pinch(q, time, order);
  else if (uShape == 2) shape = rise(q, time, order);
  else shape = eclipse(q, time, order);

  float reveal = clamp((uIntro * 1.45 - order) / 0.45, 0.0, 1.0);
  reveal = reveal * reveal * (3.0 - 2.0 * reveal);

  float scramble = 0.0;
  for (int i = 0; i < 24; i++) {
    vec4 point = uTrail[i];
    if (point.z <= 0.0) continue;
    vec2 d = p - point.xy;
    scramble = max(scramble, point.z * exp(-dot(d, d) / (uRadius * uRadius)));
  }
  for (int i = 0; i < 4; i++) {
    vec4 c = uClicks[i];
    if (c.w <= 0.0) continue;
    float d = length(p - c.xy);
    if (uClickEffect == 1) {
      scramble = max(scramble, exp(-pow((d - c.z * 0.75) / 0.06, 2.0)) * c.w);
    } else if (uClickEffect == 2) {
      float size = 0.08 + 0.22 * (1.0 - exp(-c.z * 5.0));
      scramble = max(scramble, (1.0 - smoothstep(size * 0.6, size, d)) * c.w);
    }
  }
  vec2 t = clamp(shape.xy * mix(0.7, 1.0, reveal), 0.0, 1.0);
  vec4 mixed = mix(tone(t.x), tone(t.y), shape.z);
  vec3 color = encode(labToRgb(mixed.rgb));
  float alpha = mixed.a * reveal;
  float dither = (hash12(gl_FragCoord.xy + uFrame * 13.7) - 0.5) / 255.0;
  outColor = clamp(vec4(color * alpha + dither, alpha + dither), 0.0, 1.0);
  outAux = vec4(reveal, scramble, 0.0, 1.0);
}`;

const GA_GLYPHS = `
uniform sampler2D uField;
uniform sampler2D uAux;
uniform sampler2D uAtlas;
uniform vec2 uResolution;
uniform vec2 uCell;
uniform vec2 uOffset;
uniform vec2 uAtlasGrid;
uniform float uCount;
uniform float uDensity;
uniform float uOpacity;
uniform float uFlicker;
uniform float uDepth;
uniform float uGlyphTime;
uniform float uSeedValue;
uniform float uLight;
${GA_COMMON}
float sampleGlyph(float index, vec2 local, vec2 coord, float soft) {
  float column = mod(index, uAtlasGrid.x);
  float row = floor(index / uAtlasGrid.x);
  vec2 atlasUv = vec2((column + local.x) / uAtlasGrid.x, (row + 1.0 - local.y) / uAtlasGrid.y);
  vec2 continuous = coord / uAtlasGrid;
  float scale = exp2(soft);
  return textureGrad(uAtlas, atlasUv, dFdx(continuous) * scale, dFdy(continuous) * scale).a;
}

vec4 glyphAt(vec2 px) {
  vec2 coord = (px - uOffset) / uCell;
  vec2 cell = floor(coord);
  vec2 local = coord - cell;
  vec2 uv = clamp(((cell + 0.5) * uCell + uOffset) / uResolution, vec2(0.0), vec2(1.0));
  vec4 field = texture(uField, uv);
  vec4 aux = texture(uAux, uv);
  vec3 visible = uLight > 0.5 ? field.rgb + (1.0 - field.a) : field.rgb;
  float luma = dot(visible, vec3(0.2126, 0.7152, 0.0722));
  float value = uLight > 0.5 ? clamp((1.0 - luma) * 1.5, 0.0, 1.0) : luma;
  float pick = hash12(cell + uSeedValue * 7.31);
  float level = hash12(cell * 1.73 + 4.1 + uSeedValue);
  float tick = floor(uGlyphTime * 9.0 + level * 9.0);
  float wobble = (hash12(cell * 2.31 + tick * 17.7) - 0.5) * uFlicker * 0.4 + (level - 0.5) * 0.1;
  float tone = clamp(pow(value, 0.75) + wobble, 0.0, 1.0);
  float index = floor(tone * (uCount - 1.0) + 0.5);
  float decode = max(aux.g, 1.0 - aux.r);
  if (decode > 0.02) {
    float frame = floor(uGlyphTime * 20.0);
    if (hash12(cell * 3.7 + frame * 5.3) < decode * 1.25) index = 1.0 + floor(hash12(cell + frame * 1.37) * (uCount - 1.0));
  }
  float present = step(pick, uDensity * mix(1.0, 0.3 + tone * 1.1, 0.55));
  float cutoff = smoothstep(0.03, 0.1, value);
  float focus = step(hash12(cell * 0.71 + 9.2 + uSeedValue), uDepth);
  float coverage = sampleGlyph(index, local, coord, focus * 1.2);
  float alpha = uOpacity * present * cutoff * coverage * mix(1.0, 0.35 + 0.65 * level, 0.55) * (1.0 - focus * 0.5);
  if (uLight < 0.5) {
    vec3 light = field.rgb * 0.55 + vec3(0.03) * field.a;
    return vec4(light * alpha, 0.6 * field.a * alpha);
  }
  vec3 ink = visible * 0.8;
  return vec4(ink * alpha, alpha);
}
`;

const GA_HALO = `#version 300 es
precision highp float;
uniform float uDownscale;
in vec2 vUv;
out vec4 outColor;
${GA_GLYPHS}
void main() {
  outColor = glyphAt(gl_FragCoord.xy * uDownscale);
}`;

const GA_BLUR = `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform vec2 uStep;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec4 sum = texture(uSource, vUv) * 0.2270270270;
  sum += texture(uSource, vUv + uStep * 1.3846153846) * 0.3162162162;
  sum += texture(uSource, vUv - uStep * 1.3846153846) * 0.3162162162;
  sum += texture(uSource, vUv + uStep * 3.2307692308) * 0.0702702703;
  sum += texture(uSource, vUv - uStep * 3.2307692308) * 0.0702702703;
  outColor = sum;
}`;

const GA_COMPOSITE = `#version 300 es
precision highp float;
uniform sampler2D uHalo;
uniform float uGlow;
uniform float uGradient;
uniform float uGrain;
uniform float uFrame;
in vec2 vUv;
out vec4 outColor;
${GA_GLYPHS}
void main() {
  vec4 base = texture(uField, vUv) * uGradient;
  vec4 glyph = glyphAt(gl_FragCoord.xy);
  vec4 halo = texture(uHalo, vUv) * uGlow;
  vec4 color;
  if (uLight < 0.5) {
    color = base + glyph + halo;
  } else {
    color = glyph + base * (1.0 - glyph.a);
    color += halo * 0.6 * (1.0 - color.a);
  }
  float grain = (hash12(gl_FragCoord.xy + uFrame * vec2(17.0, 59.0)) + hash12(gl_FragCoord.xy * 1.31 + uFrame * 7.0) - 1.0) * uGrain;
  float body = clamp(color.a, 0.0, 1.0);
  color.rgb += grain * (0.25 + body) * 0.5;
  color.a = clamp(color.a, 0.0, 1.0);
  color.rgb = clamp(color.rgb, 0.0, color.a);
  outColor = color;
}`;

const gaClamp = (value, min, max) => Math.min(max, Math.max(min, value));
const gaToLinear = (value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const gaToLab = ([r, g, b]) => {
  const lr = gaToLinear(r);
  const lg = gaToLinear(g);
  const lb = gaToLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};

const gaCompile = (gl, type, source) => {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
};

const gaLink = (gl, fragmentSource) => {
  const vertex = gaCompile(gl, gl.VERTEX_SHADER, GA_VERTEX);
  const fragment = gaCompile(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  return { program, uniforms: {} };
};

const gaResolve = (gl, item) => {
  if (!gl.getProgramParameter(item.program, gl.LINK_STATUS)) return false;
  const count = gl.getProgramParameter(item.program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(item.program, i);
    if (!info) continue;
    const name = info.name.replace(/\[0\]$/, '');
    item.uniforms[name] = gl.getUniformLocation(item.program, name);
  }
  return true;
};

const gaCreateTarget = (gl, count) => {
  const textures = Array.from({ length: count }, () => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  });
  return { textures, framebuffer: gl.createFramebuffer(), width: 0, height: 0 };
};

const gaSizeTarget = (gl, target, width, height) => {
  if (target.width === width && target.height === height) return;
  target.width = width;
  target.height = height;
  gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
  target.textures.forEach((texture, i) => {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, texture, 0);
  });
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
};

const gaBuildAtlas = (gl, characters, fontFamily) => {
  const list = [...new Set([...characters].filter((char) => char !== '\n' && char !== '\r'))];
  if (!list.length) list.push(' ');
  const font = `300 ${Math.round(GA_ATLAS_CELL_H * GA_FONT_SCALE)}px ${fontFamily}`;
  const columns = Math.min(GA_ATLAS_COLUMNS, list.length);
  const rows = Math.ceil(list.length / columns);
  const canvas = document.createElement('canvas');
  canvas.width = GA_ATLAS_CELL_W * columns;
  canvas.height = GA_ATLAS_CELL_H * rows;
  const context = canvas.getContext('2d');
  if (context) {
    context.font = font;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = '#fff';
    list.forEach((char, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      context.fillText(char, column * GA_ATLAS_CELL_W + GA_ATLAS_CELL_W / 2, row * GA_ATLAS_CELL_H + GA_ATLAS_CELL_H / 2 + 3);
    });
  }
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return { texture, count: list.length, grid: [columns, rows] };
};

function mountGradientASCII(container, userOpts = {}) {
  const d = (v, def) => (v === undefined ? def : v);
  const s = {
    colors: d(userOpts.colors, GA_DEFAULT_COLORS),
    shape: d(userOpts.shape, 'horizon'),
    characters: d(userOpts.characters, GA_DEFAULT_CHARS),
    cellSize: gaClamp(d(userOpts.cellSize, 18), 6, 64),
    density: gaClamp(d(userOpts.density, 0.8), 0, 1),
    glyphOpacity: gaClamp(d(userOpts.glyphOpacity, 0.85), 0, 1),
    glow: gaClamp(d(userOpts.glow, 0.2), 0, 2),
    depthOfField: gaClamp(d(userOpts.depthOfField, 0), 0, 1),
    flicker: gaClamp(d(userOpts.flicker, 0.2), 0, 1),
    softness: gaClamp(d(userOpts.softness, 0.5), 0, 1),
    scale: gaClamp(d(userOpts.scale, 1), 0.4, 2.5),
    flow: gaClamp(d(userOpts.flow, 0.5), 0, 2),
    speed: Math.max(0, d(userOpts.speed, 1)),
    gradientOpacity: gaClamp(d(userOpts.gradientOpacity, 0.9), 0, 1),
    grain: gaClamp(d(userOpts.grain, 0.08), 0, 0.4),
    variation: Math.max(0, d(userOpts.variation, 0)),
    mouseInteraction: d(userOpts.mouseInteraction, true),
    scrambleRadius: gaClamp(d(userOpts.scrambleRadius, 0.1), 0.02, 0.4),
    clickEffect: d(userOpts.clickEffect, 'wave'),
    intro: d(userOpts.intro, true),
    fontFamily: d(userOpts.fontFamily, GA_DEFAULT_FONT),
    dpr: userOpts.dpr,
  };
  s.colors = (Array.isArray(s.colors) && s.colors.length ? s.colors : GA_DEFAULT_COLORS).slice(0, GA_MAX_COLORS);
  if (s.colors.length === 1) s.colors = [s.colors[0], s.colors[0]];
  s.shape = GA_SHAPES[s.shape] ?? 0;
  s.characters = s.characters || GA_DEFAULT_CHARS;
  s.clickEffect = GA_CLICK_EFFECTS[s.clickEffect] ?? 1;

  container.classList.add('gradient-ascii');
  const canvas = document.createElement('canvas');
  canvas.className = 'gradient-ascii-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  container.textContent = '';
  container.appendChild(canvas);
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
  if (!gl) {
    container.classList.add('gradient-ascii--fallback');
    return null;
  }

  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const field = gaLink(gl, GA_FIELD);
  const halo = gaLink(gl, GA_HALO);
  const blur = gaLink(gl, GA_BLUR);
  const composite = gaLink(gl, GA_COMPOSITE);
  if (!field || !halo || !blur || !composite) {
    container.classList.add('gradient-ascii--fallback');
    return null;
  }
  const programs = [field, halo, blur, composite];
  if (!parallel && !programs.every((item) => gaResolve(gl, item))) {
    container.classList.add('gradient-ascii--fallback');
    return null;
  }
  const vao = gl.createVertexArray();
  const fieldTarget = gaCreateTarget(gl, 2);
  const haloA = gaCreateTarget(gl, 1);
  const haloB = gaCreateTarget(gl, 1);

  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const colorCache = new Map();
  const parse = (value) => {
    const key = String(value);
    const cached = colorCache.get(key);
    if (cached) return cached;
    let rgb = [0, 0, 0];
    if (probe) {
      probe.clearRect(0, 0, 1, 1);
      probe.fillStyle = '#000000';
      probe.fillStyle = key;
      probe.fillRect(0, 0, 1, 1);
      const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
      rgb = [r / 255, g / 255, b / 255];
    }
    colorCache.set(key, rgb);
    return rgb;
  };

  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
  const view = { width: 1, height: 1, ratio: 1 };
  const ramp = new Float32Array(GA_MAX_COLORS * 3);
  const clickData = new Float32Array(GA_MAX_CLICKS * 4);
  const clicks = [];
  const trailData = new Float32Array(GA_MAX_TRAIL * 4);
  const trail = [];
  const pointer = { x: 0, y: 0, inside: false };
  let atlas = null;
  let atlasKey = '';
  let paletteKey = '';
  let time = 0;
  let glyphTime = 0;
  let introClock = s.intro && !reduce ? 0 : 1;
  let frameSeed = 0;
  let grainClock = 0;
  let raf = 0;
  let last = 0;
  let visible = true;
  let disposed = false;
  let ready = !parallel;

  const linked = () =>
    !parallel || programs.every((item) => gl.getProgramParameter(item.program, parallel.COMPLETION_STATUS_KHR));

  const syncAtlas = () => {
    const key = `${s.fontFamily}|${s.characters}`;
    if (key === atlasKey && atlas) return;
    atlasKey = key;
    if (atlas) gl.deleteTexture(atlas.texture);
    atlas = gaBuildAtlas(gl, s.characters, s.fontFamily);
    document.fonts?.load?.(`300 64px ${s.fontFamily}`, s.characters).then(
      () => {
        if (disposed || atlasKey !== key) return;
        if (atlas) gl.deleteTexture(atlas.texture);
        atlas = gaBuildAtlas(gl, s.characters, s.fontFamily);
        draw();
      },
      () => {}
    );
  };

  const syncPalette = () => {
    const key = s.colors.join(',');
    if (key === paletteKey) return;
    paletteKey = key;
    s.colors.forEach((color, i) => ramp.set(gaToLab(parse(color)), i * 3));
  };

  const bindGlyphs = (program, width, height) => {
    if (!atlas) return;
    const u = program.uniforms;
    const cellH = s.cellSize * view.ratio;
    const cellW = cellH * (GA_ATLAS_CELL_W / GA_ATLAS_CELL_H);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fieldTarget.textures[0]);
    gl.uniform1i(u.uField, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, fieldTarget.textures[1]);
    gl.uniform1i(u.uAux, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, atlas.texture);
    gl.uniform1i(u.uAtlas, 2);
    gl.uniform2f(u.uResolution, width, height);
    gl.uniform2f(u.uCell, cellW, cellH);
    gl.uniform2f(
      u.uOffset,
      (width - Math.ceil(width / cellW) * cellW) / 2,
      (height - Math.ceil(height / cellH) * cellH) / 2
    );
    gl.uniform2f(u.uAtlasGrid, atlas.grid[0], atlas.grid[1]);
    gl.uniform1f(u.uCount, atlas.count);
    gl.uniform1f(u.uDensity, s.density);
    gl.uniform1f(u.uOpacity, s.glyphOpacity);
    gl.uniform1f(u.uFlicker, reduce ? 0 : s.flicker);
    gl.uniform1f(u.uDepth, s.depthOfField);
    gl.uniform1f(u.uGlyphTime, glyphTime);
    gl.uniform1f(u.uSeedValue, s.variation);
    gl.uniform1f(u.uLight, 0);
  };

  function draw() {
    if (!ready) return;
    const aspect = view.width / view.height;
    syncAtlas();
    syncPalette();
    gl.bindVertexArray(vao);
    gl.disable(gl.BLEND);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fieldTarget.framebuffer);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.viewport(0, 0, fieldTarget.width, fieldTarget.height);
    gl.useProgram(field.program);
    const fu = field.uniforms;
    gl.uniform1f(fu.uAspect, aspect);
    gl.uniform1f(fu.uTime, time);
    gl.uniform1i(fu.uShape, s.shape);
    gl.uniform3fv(fu.uRamp, ramp);
    gl.uniform1i(fu.uCount, s.colors.length);
    gl.uniform1f(fu.uScale, s.scale);
    gl.uniform1f(fu.uSoftness, s.softness);
    gl.uniform1f(fu.uFlow, s.flow);
    gl.uniform2f(fu.uSeed, s.variation * 3.17, s.variation * 1.91);
    gl.uniform4fv(fu.uTrail, trailData);
    gl.uniform1f(fu.uRadius, s.scrambleRadius);
    gl.uniform4fv(fu.uClicks, clickData);
    gl.uniform1i(fu.uClickEffect, s.clickEffect);
    gl.uniform1f(fu.uIntro, introClock);
    gl.uniform1f(fu.uFrame, frameSeed);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const glowing = s.glow > 0.001;
    if (glowing) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, haloA.framebuffer);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      gl.viewport(0, 0, haloA.width, haloA.height);
      gl.useProgram(halo.program);
      bindGlyphs(halo, canvas.width, canvas.height);
      gl.uniform1f(halo.uniforms.uDownscale, canvas.width / haloA.width);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.useProgram(blur.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(blur.uniforms.uSource, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, haloB.framebuffer);
      gl.bindTexture(gl.TEXTURE_2D, haloA.textures[0]);
      gl.uniform2f(blur.uniforms.uStep, 1 / haloA.width, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, haloA.framebuffer);
      gl.bindTexture(gl.TEXTURE_2D, haloB.textures[0]);
      gl.uniform2f(blur.uniforms.uStep, 0, 1 / haloA.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(composite.program);
    bindGlyphs(composite, canvas.width, canvas.height);
    const cu = composite.uniforms;
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, haloA.textures[0]);
    gl.uniform1i(cu.uHalo, 3);
    gl.uniform1f(cu.uGlow, glowing ? s.glow : 0);
    gl.uniform1f(cu.uGradient, s.gradientOpacity);
    gl.uniform1f(cu.uGrain, s.grain);
    gl.uniform1f(cu.uFrame, frameSeed);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function resize() {
    view.width = Math.max(1, container.clientWidth);
    view.height = Math.max(1, container.clientHeight);
    view.ratio = Math.min(s.dpr || window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(view.width * view.ratio));
    canvas.height = Math.max(1, Math.round(view.height * view.ratio));
    gaSizeTarget(
      gl,
      fieldTarget,
      Math.max(1, Math.round(canvas.width / 2)),
      Math.max(1, Math.round(canvas.height / 2))
    );
    const haloWidth = Math.max(1, Math.round(canvas.width / 4));
    const haloHeight = Math.max(1, Math.round(canvas.height / 4));
    gaSizeTarget(gl, haloA, haloWidth, haloHeight);
    gaSizeTarget(gl, haloB, haloWidth, haloHeight);
    draw();
    wake();
  }

  function updateInput(dt) {
    trail.forEach((point) => {
      point.age += dt;
    });
    while (trail.length && trail[trail.length - 1].age > GA_TRAIL_LIFE) trail.pop();
    for (let i = 0; i < GA_MAX_TRAIL; i++) {
      const point = trail[i];
      if (!point) {
        trailData[i * 4 + 2] = 0;
        continue;
      }
      const k = 1 - point.age / GA_TRAIL_LIFE;
      trailData.set([point.x, point.y, k * k, 0], i * 4);
    }
    clicks.forEach((click) => {
      click.age += dt;
    });
    while (clicks.length && clicks[clicks.length - 1].age > GA_CLICK_LIFE) clicks.pop();
    for (let i = 0; i < GA_MAX_CLICKS; i++) {
      const click = clicks[i];
      if (!click) {
        clickData[i * 4 + 3] = 0;
        continue;
      }
      const k = click.age / GA_CLICK_LIFE;
      const envelope = Math.min(1, click.age / 0.08) * (1 - k) * (1 - k);
      clickData.set([click.x, click.y, click.age, envelope], i * 4);
    }
  }

  function frame(now) {
    raf = 0;
    if (disposed || !canvas.isConnected) {
      dispose();
      return;
    }
    if (!visible || document.hidden) return;
    if (!ready) {
      if (!gl.isContextLost() && !linked()) {
        raf = requestAnimationFrame(frame);
        return;
      }
      if (!programs.every((item) => gaResolve(gl, item))) {
        dispose();
        return;
      }
      ready = true;
    }
    const dt = last ? gaClamp((now - last) / 1000, 0.001, 0.05) : 1 / 60;
    last = now;
    if (!reduce) {
      time += dt * s.speed * 0.5;
      glyphTime += dt * Math.max(s.speed, 0.15);
    }
    if (introClock < 1) introClock = Math.min(1, introClock + dt / GA_INTRO_SECONDS);
    grainClock += dt;
    if (!reduce && grainClock > 1 / 24) {
      grainClock = 0;
      frameSeed = (frameSeed + 1) % 97;
    }
    updateInput(dt);
    draw();
    const busy = !reduce || introClock < 1 || clicks.length > 0 || trail.length > 0;
    if (busy) raf = requestAnimationFrame(frame);
    else last = 0;
  }

  function wake() {
    if (!raf && !disposed && visible && !document.hidden) raf = requestAnimationFrame(frame);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    resizeObserver.disconnect();
    intersection.disconnect();
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerdown', onPointerDown);
    document.removeEventListener('visibilitychange', onVisibility);
    [fieldTarget, haloA, haloB].forEach((target) => {
      target.textures.forEach((texture) => gl.deleteTexture(texture));
      gl.deleteFramebuffer(target.framebuffer);
    });
    if (atlas) gl.deleteTexture(atlas.texture);
    gl.deleteVertexArray(vao);
    if (canvas.isConnected) {
      if (!gl.isContextLost() && !linked()) {
        requestAnimationFrame(release);
        return;
      }
      programs.forEach((item) => gl.deleteProgram(item.program));
    } else {
      programs.forEach((item) => gl.deleteProgram(item.program));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  }

  function release() {
    if (gl.isContextLost()) return;
    if (!ready && !linked()) {
      requestAnimationFrame(release);
      return;
    }
    programs.forEach((item) => gl.deleteProgram(item.program));
  }

  const locate = (event) => {
    const rect = container.getBoundingClientRect();
    const x = (event.clientX - rect.left) / Math.max(1, rect.width);
    const y = 1 - (event.clientY - rect.top) / Math.max(1, rect.height);
    const aspect = rect.width / Math.max(1, rect.height);
    pointer.inside = x >= 0 && x <= 1 && y >= 0 && y <= 1;
    pointer.x = (x - 0.5) * aspect;
    pointer.y = y - 0.5;
  };

  const onPointerMove = (event) => {
    locate(event);
    if (!pointer.inside || !s.mouseInteraction || reduce) return;
    const head = trail[0];
    const gap = head ? Math.hypot(pointer.x - head.x, pointer.y - head.y) : Infinity;
    if (gap < GA_TRAIL_STEP) return;
    if (head && head.age < 0.1) {
      const steps = Math.min(6, Math.floor(gap / (GA_TRAIL_STEP * 2)));
      for (let i = 1; i <= steps; i++) {
        const k = i / (steps + 1);
        trail.unshift({ x: head.x + (pointer.x - head.x) * k, y: head.y + (pointer.y - head.y) * k, age: 0 });
      }
    }
    trail.unshift({ x: pointer.x, y: pointer.y, age: 0 });
    trail.length = Math.min(trail.length, GA_MAX_TRAIL);
    wake();
  };

  const onPointerDown = (event) => {
    locate(event);
    if (!pointer.inside || !s.clickEffect || reduce) return;
    clicks.unshift({ x: pointer.x, y: pointer.y, age: 0 });
    if (clicks.length > GA_MAX_CLICKS) clicks.pop();
    wake();
  };

  const onVisibility = () => {
    last = 0;
    wake();
  };

  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  if (resizeObserver) resizeObserver.observe(container);
  const intersection = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver((entries) => {
    visible = entries.some((entry) => entry.isIntersecting);
    if (visible) {
      last = 0;
      wake();
    }
  }) : null;
  if (intersection) intersection.observe(container);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);
  resize();
  wake();

  return { dispose };
}
