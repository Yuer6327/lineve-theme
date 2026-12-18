/**
 * Client-side script to render Mermaid diagrams.
 * Loaded unconditionally on all pages for Swup compatibility.
 * Listens for swup:contentReplaced to re-render on page transitions.
 *
 * Wrapped in an IIFE with a window-level idempotence guard: SwupScriptsPlugin
 * re-executes <head> scripts on every page transition; the guard also prevents
 * observers/swup hooks from accumulating across navigations (2026-11 audit).
 */
(function () {
  // window 级守卫：本文件是 head 外链 classic 脚本，SwupScriptsPlugin 每次切页都会
  // 克隆重执行；不守卫会随切页累积 MutationObserver 与 page:view 钩子（主题切换时
  // N 份回调并发重渲染、内存线性增长，2026-11 审查 R3/R4）。挂一次钩子即终身有效。
  if (window.__mermaidRenderReady) return;
  window.__mermaidRenderReady = true;

  let isRendering = false;
  let mermaidLoaded = false;
  let pendingRender = false;

  // 图内文字始终跟随站点深浅色，但配色不用 Mermaid 自带主题（带彩色），
  // 而是用 base 主题 + 本站两级灰阶 themeVariables；切换 html.dark 时重渲染。
  // A = 深块（浅色模式墨色 / 深色模式亮灰），B = 中灰；文字随块底色取纸色或近黑。
  const BLOCK_A = { light: "#222222", dark: "#e6e6e6" };
  const BLOCK_B = { light: "#707070", dark: "#7e7e7e" };
  const ON_A = { light: "#f7f7f7", dark: "#0e0e0e" };
  const ON_B = { light: "#ffffff", dark: "#0e0e0e" };
  const INK = { light: "#222222", dark: "#e6e6e6" };
  const PAPER = { light: "#f7f7f7", dark: "#0e0e0e" };
  const LINE = { light: "#777777", dark: "#6f6f6f" };
  const SOFT = { light: "#ededed", dark: "#191919" };

  function getThemeVariables() {
    const dark = document.documentElement.classList.contains("dark");
    const mode = dark ? "dark" : "light";
    const a = BLOCK_A[mode];
    const b = BLOCK_B[mode];
    const variables = {
      darkMode: dark,
      background: PAPER[mode],
      primaryColor: a,
      primaryTextColor: ON_A[mode],
      primaryBorderColor: a,
      secondaryColor: b,
      secondaryTextColor: ON_B[mode],
      tertiaryColor: SOFT[mode],
      tertiaryTextColor: INK[mode],
      lineColor: LINE[mode],
      textColor: INK[mode],
      mainBkg: a,
      nodeBorder: a,
      nodeTextColor: ON_A[mode],
      clusterBkg: SOFT[mode],
      clusterBorder: LINE[mode],
      edgeLabelBackground: PAPER[mode],
      titleColor: INK[mode],
      pieSectionTextColor: dark ? ON_A[mode] : "#ffffff",
      pieLegendTextColor: INK[mode],
      pieTitleTextColor: INK[mode],
      pieStrokeColor: PAPER[mode],
      pieOuterStrokeColor: LINE[mode],
      pieOpacity: "1",
      pieStrokeWidth: "2px",
      xyChart: {
        backgroundColor: PAPER[mode],
        titleColor: INK[mode],
        xAxisLabelColor: INK[mode],
        xAxisTitleColor: INK[mode],
        xAxisTickColor: LINE[mode],
        xAxisLineColor: LINE[mode],
        yAxisLabelColor: INK[mode],
        yAxisTitleColor: INK[mode],
        yAxisTickColor: LINE[mode],
        yAxisLineColor: LINE[mode],
        plotColorPalette: [a, b, a, b, a, b, a, b].join(","),
      },
      // 其它图类型（sequence/class/state 等）也给一套灰阶，避免回落到彩色默认值。
      actorBkg: a,
      actorBorder: a,
      actorTextColor: ON_A[mode],
      actorLineColor: LINE[mode],
      signalColor: LINE[mode],
      signalTextColor: INK[mode],
      labelBoxBkgColor: b,
      labelBoxBorderColor: b,
      labelTextColor: ON_B[mode],
      loopTextColor: INK[mode],
      noteBkgColor: b,
      noteBorderColor: b,
      noteTextColor: ON_B[mode],
      activationBkgColor: b,
      activationBorderColor: LINE[mode],
      sequenceNumberColor: ON_B[mode],
    };

    for (let i = 1; i <= 12; i++) variables[`pie${i}`] = i % 2 ? a : b;
    for (let i = 0; i < 12; i++) {
      variables[`cScale${i}`] = i % 2 ? a : b;
      variables[`cScaleLabel${i}`] = i % 2 ? ON_A[mode] : ON_B[mode];
    }
    for (let i = 0; i < 8; i++) {
      variables[`git${i}`] = i % 2 ? a : b;
      variables[`gitBranchLabel${i}`] = i % 2 ? ON_A[mode] : ON_B[mode];
    }
    return variables;
  }

  async function renderMermaidDiagrams() {
    // 先检查页面是否有 mermaid 图，没有则直接返回 —— 避免首页等无图页面
    // 白下载 788KB 的 mermaid.min.js（原实现先 await loadMermaid() 再查元素）
    const mermaidElements = document.querySelectorAll("div.mermaid");
    if (mermaidElements.length === 0) return;

    if (isRendering) {
      pendingRender = true;
      return;
    }
    isRendering = true;

    try {
      if (!mermaidLoaded) {
        await loadMermaid();
      }

      mermaid.initialize({
        startOnLoad: false,
        theme: "base",
        themeVariables: getThemeVariables(),
        securityLevel: "loose",
        fontFamily: "inherit",
        fontSize: 14,
      });

      const renderPromises = Array.from(mermaidElements).map(async (element, index) => {
        if (element.querySelector("svg")) return;

        const graphDefinition = element.textContent.trim();
        if (!graphDefinition) return;

        try {
          const { svg } = await mermaid.render(`mermaid-${Date.now()}-${index}`, graphDefinition);
          element.innerHTML = svg;
          element.classList.add("mermaid-rendered");
        } catch (error) {
          console.error("Mermaid render error:", error);
          element.innerHTML = `<div class="mermaid-error">Failed to render diagram: ${error.message}</div>`;
        }
      });

      await Promise.all(renderPromises);
    } catch (error) {
      console.error("Mermaid initialization error:", error);
    } finally {
      isRendering = false;
      if (pendingRender) {
        pendingRender = false;
        renderMermaidDiagrams();
      }
    }
  }

  async function loadMermaid() {
    return new Promise((resolve, reject) => {
      if (typeof mermaid !== "undefined") {
        mermaidLoaded = true;
        resolve(mermaid);
        return;
      }

      const script = document.createElement("script");
      script.src = "/mermaid.min.js";
      script.async = true;
      script.onload = () => {
        mermaidLoaded = true;
        resolve(mermaid);
      };
      script.onerror = () => {
        reject(new Error("Failed to load Mermaid from local file"));
      };
      document.head.appendChild(script);
    });
  }

  function setupThemeObserver() {
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.type === "attributes" && mutation.attributeName === "class") {
          const wasDark = mutation.oldValue?.includes("dark") || false;
          const isDark = document.documentElement.classList.contains("dark");
          if (wasDark !== isDark && mermaidLoaded) {
            document.querySelectorAll("div.mermaid.mermaid-rendered").forEach((el) => {
              const content = el.getAttribute("data-original-content");
              if (content) {
                el.innerHTML = content;
                el.classList.remove("mermaid-rendered");
              }
            });
            renderMermaidDiagrams();
          }
        }
      });
    });

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
      attributeOldValue: true,
    });
  }

  function storeOriginalContent() {
    document.querySelectorAll("div.mermaid").forEach((el) => {
      if (!el.hasAttribute("data-original-content")) {
        el.setAttribute("data-original-content", el.textContent.trim());
      }
    });
  }

  function setupSwupObserver() {
    const rerender = () => {
      storeOriginalContent();
      renderMermaidDiagrams();
    };

    // Use Swup 4 hooks API (@swup/astro fires page:view, not swup:contentReplaced)
    if (window?.swup?.hooks) {
      window.swup.hooks.on("page:view", rerender);
    } else {
      document.addEventListener("swup:enable", () => {
        if (window?.swup?.hooks) {
          window.swup.hooks.on("page:view", rerender);
        }
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      storeOriginalContent();
      renderMermaidDiagrams();
      setupThemeObserver();
      setupSwupObserver();
    });
  } else {
    storeOriginalContent();
    renderMermaidDiagrams();
    setupThemeObserver();
    setupSwupObserver();
  }
})();
