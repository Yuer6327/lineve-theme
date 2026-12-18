/**
 * Original Thinking 曲线加载动画
 * 用于图片占位与阅读量等异步内容。颜色走 currentColor / --primary，跟随明暗主题。
 * 全站共享一条 rAF，节点被 Swup 卸掉后下一帧自动回收。
 */
(function () {
  if (window.__curveLoaderReady) {
    if (window.CurveLoader) window.CurveLoader.scan(document);
    return;
  }
  window.__curveLoaderReady = true;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const BASE = {
    particleCount: 48,
    trailSpan: 0.38,
    durationMs: 4600,
    rotationDurationMs: 28000,
    pulseDurationMs: 4200,
    strokeWidth: 5.5,
    baseRadius: 7,
    detailAmplitude: 3,
    petalCount: 7,
    curveScale: 3.9,
  };
  const COMPACT = {
    particleCount: 18,
    trailSpan: 0.42,
    durationMs: 4600,
    rotationDurationMs: 28000,
    pulseDurationMs: 4200,
    strokeWidth: 4.4,
    baseRadius: 7,
    detailAmplitude: 3,
    petalCount: 7,
    curveScale: 3.9,
  };

  const instances = new Set();
  let rafId = 0;
  let startedAt = 0;
  let reduceMotion = false;

  try {
    reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (e) {}

  function pointAt(progress, detailScale, cfg) {
    const t = progress * Math.PI * 2;
    const petals = Math.round(cfg.petalCount);
    const x = cfg.baseRadius * Math.cos(t) - cfg.detailAmplitude * detailScale * Math.cos(petals * t);
    const y = cfg.baseRadius * Math.sin(t) - cfg.detailAmplitude * detailScale * Math.sin(petals * t);
    return {
      x: 50 + x * cfg.curveScale,
      y: 50 + y * cfg.curveScale,
    };
  }

  function normalizeProgress(progress) {
    return ((progress % 1) + 1) % 1;
  }

  function getDetailScale(time, cfg) {
    const pulseProgress = (time % cfg.pulseDurationMs) / cfg.pulseDurationMs;
    return 0.52 + ((Math.sin(pulseProgress * Math.PI * 2 + 0.55) + 1) / 2) * 0.48;
  }

  function getRotation(time, cfg) {
    return -((time % cfg.rotationDurationMs) / cfg.rotationDurationMs) * 360;
  }

  function buildPath(detailScale, cfg, steps) {
    let d = '';
    for (let i = 0; i <= steps; i++) {
      const p = pointAt(i / steps, detailScale, cfg);
      d += (i === 0 ? 'M' : 'L') + ' ' + p.x.toFixed(2) + ' ' + p.y.toFixed(2) + ' ';
    }
    return d;
  }

  function createSvg(cfg, compact) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const g = document.createElementNS(SVG_NS, 'g');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    path.setAttribute('opacity', reduceMotion ? '0.28' : '0.1');
    path.setAttribute('stroke-width', String(cfg.strokeWidth));
    g.appendChild(path);
    const particles = [];
    if (!reduceMotion) {
      for (let i = 0; i < cfg.particleCount; i++) {
        const circle = document.createElementNS(SVG_NS, 'circle');
        circle.setAttribute('fill', 'currentColor');
        g.appendChild(circle);
        particles.push(circle);
      }
    }
    svg.appendChild(g);
    return { svg, g, path, particles, steps: compact ? 160 : 320 };
  }

  function tick(now) {
    if (!instances.size) {
      rafId = 0;
      return;
    }
    if (!startedAt) startedAt = now;
    const time = now - startedAt;
    for (const inst of instances) {
      if (!inst.el.isConnected) {
        instances.delete(inst);
        continue;
      }
      inst.update(time);
    }
    if (instances.size) rafId = requestAnimationFrame(tick);
    else rafId = 0;
  }

  function ensureLoop() {
    if (!rafId && instances.size) rafId = requestAnimationFrame(tick);
  }

  function mount(el, opts) {
    if (!el || el.__curveInst) return el.__curveInst;
    const compact = !!(opts && opts.compact);
    const cfg = compact ? COMPACT : BASE;
    const nodes = createSvg(cfg, compact);
    el.textContent = '';
    el.appendChild(nodes.svg);

    const inst = {
      el,
      cfg,
      nodes,
      update(time) {
        const progress = (time % cfg.durationMs) / cfg.durationMs;
        const detailScale = getDetailScale(time, cfg);
        nodes.g.setAttribute('transform', 'rotate(' + getRotation(time, cfg) + ' 50 50)');
        nodes.path.setAttribute('d', buildPath(detailScale, cfg, nodes.steps));
        const last = cfg.particleCount - 1 || 1;
        for (let i = 0; i < nodes.particles.length; i++) {
          const tailOffset = i / last;
          const p = pointAt(normalizeProgress(progress - tailOffset * cfg.trailSpan), detailScale, cfg);
          const fade = Math.pow(1 - tailOffset, 0.56);
          const node = nodes.particles[i];
          node.setAttribute('cx', p.x.toFixed(2));
          node.setAttribute('cy', p.y.toFixed(2));
          node.setAttribute('r', (0.9 + fade * 2.7).toFixed(2));
          node.setAttribute('opacity', (0.04 + fade * 0.96).toFixed(3));
        }
      },
    };

    if (reduceMotion) {
      nodes.path.setAttribute('d', buildPath(0.76, cfg, nodes.steps));
    } else {
      instances.add(inst);
      ensureLoop();
    }

    el.__curveInst = inst;
    return inst;
  }

  function unmount(el) {
    if (!el) return;
    const inst = el.__curveInst;
    if (!inst) {
      el.replaceChildren();
      return;
    }
    instances.delete(inst);
    el.__curveInst = null;
    el.replaceChildren();
  }

  function imageReady(img) {
    return !!(img && img.complete && img.naturalWidth > 0);
  }

  function bindOverlay(overlay) {
    if (!overlay || overlay.dataset.curveBound === '1') return;
    overlay.dataset.curveBound = '1';
    const host = overlay.parentElement;
    if (!host) return;
    const compact = overlay.classList.contains('curve-loader--inline');
    const img = host.querySelector('img');
    if (!img) {
      mount(overlay, { compact: compact });
      return;
    }
    const done = function () {
      host.classList.add('is-loaded');
      unmount(overlay);
    };
    if (imageReady(img)) {
      done();
      return;
    }
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
    const io = new IntersectionObserver(
      function (entries) {
        for (let i = 0; i < entries.length; i++) {
          if (!entries[i].isIntersecting) continue;
          if (!host.classList.contains('is-loaded')) mount(overlay, { compact: compact });
          io.disconnect();
          break;
        }
      },
      { rootMargin: '240px 0px' },
    );
    io.observe(overlay);
  }

  function wrapMarkdownImage(img) {
    if (img.closest('.curve-loader-host, .img-lazy, #banner, .friend-link-card')) return;
    if (img.closest('a.card-github')) return;
    const host = document.createElement('span');
    host.className = 'curve-loader-host';
    img.replaceWith(host);
    host.appendChild(img);
    if (!img.hasAttribute('loading')) img.setAttribute('loading', 'lazy');
    if (!img.hasAttribute('decoding')) img.setAttribute('decoding', 'async');
    const overlay = document.createElement('span');
    overlay.className = 'curve-loader';
    overlay.setAttribute('data-curve-loader', '');
    overlay.setAttribute('aria-hidden', 'true');
    host.appendChild(overlay);
    bindOverlay(overlay);
  }

  function scan(root) {
    const scope = root || document;
    scope.querySelectorAll('[data-curve-loader]').forEach(bindOverlay);
    scope.querySelectorAll('.custom-md img').forEach(wrapMarkdownImage);
  }

  window.CurveLoader = { mount, unmount, scan, bindOverlay };

  function setupSwup() {
    if (window.__curveLoaderSwupRegistered) return;
    window.__curveLoaderSwupRegistered = true;
    const onView = function () {
      setTimeout(function () {
        scan(document);
      }, 40);
    };
    if (window.swup && window.swup.hooks) {
      window.swup.hooks.on('page:view', onView);
    } else {
      document.addEventListener('swup:enable', function () {
        if (window.swup && window.swup.hooks) {
          window.swup.hooks.on('page:view', onView);
        }
      });
    }
  }

  function init() {
    scan(document);
    setupSwup();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
