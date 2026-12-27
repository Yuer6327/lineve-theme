/**
 * Client-side script to render Mermaid diagrams (Mermaid 13, on-demand ESM build).
 * Loaded unconditionally on all pages for Swup compatibility (Layout.astro adds ?v=<ver> for cache busting).
 * Listens for Swup page:view to re-render on page transitions.
 *
 * Wrapped in an IIFE with a window-level idempotence guard: SwupScriptsPlugin
 * re-executes <head> scripts on every page transition; the guard also prevents
 * observers/swup hooks from accumulating across navigations (2026-11 audit).
 */
(function () {
  // window 级守卫：本文件是 head 外链 classic 脚本，SwupScriptsPlugin 每次切页都会
  // 克隆重执行；不守卫会随切页累积 MutationObserver 与 page:view 钩子。挂一次钩子即终身有效。
  if (window.__mermaidRenderReady) return;
  window.__mermaidRenderReady = true;

  let isRendering = false;
  let mermaidApi = null;
  let mermaidLoadPromise = null;
  let pendingRender = false;
  let renderSeq = 0;
  // 内存兜底源码表：即使 DOM 属性因故缺失也能恢复原始源码重绘
  const sourceByElement = new WeakMap();

  // Mermaid 按版本分目录存放（/mermaid/<version>/），不同版本入口与 chunk 天然隔离，
  // 因此 /mermaid/* 可以放心使用 immutable 长缓存，不会出现新旧 chunk 混用。
  // 升级 mermaid 依赖时同步修改此处版本号；scripts/copy-mermaid.js 会校验两者一致，不一致直接构建报错。
  const MERMAID_VERSION = "13.0.0";
  const MERMAID_ENTRY_URL = `/mermaid/${MERMAID_VERSION}/mermaid.esm.min.mjs`;
  // 同时匹配 div.mermaid 与 div[data-mermaid]：加载期间临时摘下 mermaid 类防默认实例抢跑时仍能找到容器
  const MERMAID_SELECTOR = "div.mermaid, div[data-mermaid]";

  // 图内文字始终跟随站点深浅色，但配色不用 Mermaid 自带彩色主题，
  // 而是用 base 主题 + 本站两级灰阶；切换 html.dark 时重渲染。
  // A = 深块（浅色模式墨色 / 深色模式亮灰），B = 中灰；文字随块底色取纸色或近黑。
  const BLOCK_A = { light: "#222222", dark: "#e6e6e6" };
  const BLOCK_B = { light: "#707070", dark: "#7e7e7e" };
  const ON_A = { light: "#f7f7f7", dark: "#0e0e0e" };
  const ON_B = { light: "#ffffff", dark: "#0e0e0e" };
  const INK = { light: "#222222", dark: "#e6e6e6" };
  const PAPER = { light: "#f7f7f7", dark: "#0e0e0e" };
  const LINE = { light: "#777777", dark: "#6f6f6f" };
  const SOFT = { light: "#ededed", dark: "#191919" };
  // ER 属性行交替底色：浅色用浅灰/纸色配深字，深色用深纸面灰配浅字（与亮灰标题块拉开层次），对比度均 >12:1
  const ER_ROW_ODD = { light: "#ededed", dark: "#191919" };
  const ER_ROW_EVEN = { light: "#f7f7f7", dark: "#242424" };
  const ER_ROW_INK = { light: "#222222", dark: "#e6e6e6" };

  // 不能用 "inherit"：Mermaid 13 用 canvas measureText 量宽，"14px inherit" 是非法 CSS 简写，
  // canvas 会静默退回 10px sans-serif 测量，导致长标签/类图成员文字溢出节点框。
  // 容器已设 font-family: var(--font-ui)（markdown.css），读取它解析后的具体无衬线栈（含中文回退），
  // 让 canvas 量宽与 SVG 实际渲染用同一个字体栈。
  function getResolvedFontFamily() {
    const sample = document.querySelector(MERMAID_SELECTOR) || document.body;
    const computed = window.getComputedStyle(sample).fontFamily;
    return computed || '"PingFang SC", "Hiragino Sans GB", "Segoe UI", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif';
  }

  function getThemeVariables(dark, fontFamily) {
    const mode = dark ? "dark" : "light";
    const a = BLOCK_A[mode];
    const b = BLOCK_B[mode];
    const onA = ON_A[mode];
    const onB = ON_B[mode];
    const ink = INK[mode];
    const paper = PAPER[mode];
    const line = LINE[mode];
    const soft = SOFT[mode];
    const variables = {
      darkMode: dark,
      background: paper,
      canvasBkg: paper,
      canvasTextColor: ink,
      primaryColor: a,
      primaryTextColor: onA,
      primaryBorderColor: a,
      secondaryColor: b,
      secondaryTextColor: onB,
      tertiaryColor: soft,
      tertiaryTextColor: ink,
      lineColor: line,
      textColor: ink,
      mainBkg: a,
      nodeBorder: a,
      nodeTextColor: onA,
      clusterBkg: soft,
      clusterBorder: line,
      edgeLabelBackground: paper,
      titleColor: ink,
      fontFamily: fontFamily,
      fontSize: "14px",
      classText: ink,
      stateLabelColor: ink,
      // 状态图复合状态：标题条浅灰底 + 墨字（mainBkg 也是 A，若复合标题默认取 mainBkg 会字底同色）
      compositeTitleBackground: soft,
      compositeTitleColor: ink,
      compositeBackground: paper,
      stateBkg: a,
      stateEdgeLabelBackground: paper,
      stateEdgeLabelColor: ink,
      altBackground: paper,
      transitionColor: line,
      transitionLabelColor: ink,
      // ER：实体名底色 A、文字 onA；属性行显式给 rowOdd/rowEven（mermaid 内部读取的键名），
      // 文字色 erRowOdd/EvenTextColor 兜底，且脚本内联样式会再精确写一次
      rowOdd: ER_ROW_ODD[mode],
      rowEven: ER_ROW_EVEN[mode],
      erRowOddTextColor: ER_ROW_INK[mode],
      erRowEvenTextColor: ER_ROW_INK[mode],
      // 四象限图：浅纸/灰纸象限底 + 墨色文字；数据点实心 A、点标签墨色（在纸色背景上）
      quadrant1Fill: soft,
      quadrant2Fill: paper,
      quadrant3Fill: paper,
      quadrant4Fill: soft,
      quadrant1TextFill: ink,
      quadrant2TextFill: ink,
      quadrant3TextFill: ink,
      quadrant4TextFill: ink,
      quadrantPointFill: a,
      quadrantPointTextFill: ink,
      quadrantXAxisTextFill: ink,
      quadrantYAxisTextFill: ink,
      quadrantTitleFill: ink,
      quadrantExternalBorderStrokeFill: line,
      quadrantInternalBorderStrokeFill: line,
      // 甘特图
      taskBkgColor: a,
      taskBorderColor: a,
      taskTextColor: onA,
      sectionBkgColor: soft,
      altSectionBkgColor: soft,
      gridColor: line,
      // 饼图
      pieSectionTextColor: "#ffffff",
      pieLegendTextColor: ink,
      pieTitleTextColor: ink,
      pieStrokeColor: paper,
      pieOuterStrokeColor: line,
      pieOpacity: "1",
      pieStrokeWidth: "2px",
      // ER 鸭掌关系标记填充与描边
      erMarkerFill: paper,
      erMarkerStroke: line,
      // 时序图
      actorBkg: a,
      actorBorder: a,
      actorTextColor: onA,
      actorLineColor: line,
      signalColor: line,
      signalTextColor: ink,
      labelBoxBkgColor: b,
      labelBoxBorderColor: b,
      labelTextColor: onB,
      loopTextColor: ink,
      noteBkgColor: b,
      noteBorderColor: b,
      noteTextColor: onB,
      activationBkgColor: b,
      activationBorderColor: line,
      sequenceNumberColor: onB,
    };

    for (let i = 1; i <= 12; i++) variables[`pie${i}`] = i % 2 ? a : b;
    // 思维导图按槽位取色：根节点读 git0/gitBranchLabel0，第 k 个分支读 cScale<k+1> / cScaleLabel<k+1>。
    // 实际脚本内联样式也会按节点 section-n 再染一次，这里保证未被内联覆盖的元素同样灰阶。
    variables.git0 = a;
    variables.gitBranchLabel0 = onA;
    // 槽位 0..11 全部显式给出：漏掉 cScale0 时 base 主题会自动算出色相/亮度偏移色（深色下深字深底）
    variables.cScale0 = b;
    variables.cScaleLabel0 = onB;
    variables.cScaleInv0 = "#525252";
    for (let i = 1; i <= 11; i++) {
      const evenBranch = (i - 1) % 2 === 0;
      variables[`cScale${i}`] = evenBranch ? a : b;
      variables[`cScaleLabel${i}`] = evenBranch ? onA : onB;
      variables[`cScaleInv${i}`] = evenBranch ? "#525252" : "#d0d0d0";
    }
    for (let i = 0; i < 8; i++) {
      variables[`git${i}`] = i % 2 ? b : a;
      variables[`gitBranchLabel${i}`] = i % 2 ? onB : onA;
    }
    // v13 的 xychart 读取扁平的 plotColorArray
    variables.plotColorArray = [a, b, a, b, a, b, a, b].join(",");
    // 用户旅程图（journey）：段落/任务块 fillType0..7、表情底 faceColor、角色圆点 actor0..5（不影响时序图 actorBkg）
    for (let i = 0; i < 8; i++) variables[`fillType${i}`] = i % 2 === 0 ? a : b;
    variables.faceColor = soft;
    for (let i = 0; i < 6; i++) variables[`actor${i}`] = i % 2 === 0 ? a : b;
    // Cynefin 框架图：灰阶域底色 + 线色边界/箭头 + 墨字（覆盖经典主题里的彩色默认色）
    variables.cynefinComplexBg = soft;
    variables.cynefinComplicatedBg = paper;
    variables.cynefinChaoticBg = soft;
    variables.cynefinClearBg = paper;
    variables.cynefinConfusionBg = soft;
    variables.cynefinBoundaryColor = line;
    variables.cynefinCliffColor = a;
    variables.cynefinArrowColor = line;
    variables.cynefinTextColor = ink;
    variables.cynefinLabelColor = ink;
    return variables;
  }

  function getBaseConfig(dark, fontFamily) {
    return {
      startOnLoad: false,
      theme: "base",
      themeVariables: getThemeVariables(dark, fontFamily),
      // v13 的 securityLevel 只有 strict / loose / stricter；strict 同样允许 <br/> 换行与普通链接，
      // 且不允许图表源码注入脚本或点击回调（本站用灰阶渲染，也不需要回调）。
      securityLevel: "strict",
      fontFamily: fontFamily,
      fontSize: 14,
    };
  }

  function setTextFill(root, color) {
    root.querySelectorAll("text, tspan").forEach((t) => {
      t.style.fill = color;
      t.style.color = color;
    });
  }

  /**
   * v13 新版布局器的 SVG 结构：节点是 `.nodes > g.node` 下的 <rect>/<polygon>/<circle>/<path>。
   * 在这里写内联样式，让各图类型保持本站 A/B 交替灰阶，并保证文字与所在底色有足够对比度。
   */
  function applyGrayscaleStyling(el, dark, fontFamily) {
    const mode = dark ? "dark" : "light";
    const a = BLOCK_A[mode];
    const b = BLOCK_B[mode];
    const onA = ON_A[mode];
    const onB = ON_B[mode];
    const ink = INK[mode];
    const paper = PAPER[mode];
    const line = LINE[mode];
    const soft = SOFT[mode];

    const svg = el.querySelector("svg");
    if (!svg) return;
    const role = svg.getAttribute("aria-roledescription") || "";

    svg.style.fontFamily = fontFamily || getResolvedFontFamily();

    // 连接线描边（排除 marker 的 <g> 与 <path class="marker">，避免把类图/时序图标记底色盖掉）
    svg.querySelectorAll(".edgePaths path:not(.marker)").forEach((p) => {
      if (p.closest("g.marker")) return;
      p.style.stroke = line;
      if (p.getAttribute("fill") !== "none") p.style.fill = "none";
    });

    // 箭头与关系标记：
    // - composition（类图组合 ◆）与 dependency / 普通箭头：实心，填充线色
    // - aggregation（聚合 ◇）/ extension（继承 △）：空心，纸色填充 + 线色描边
    // - ER 的 marker 是 <g class="marker">（内含空心 path 线条与 paper 底圆圈），按子元素逐个处理
    svg.querySelectorAll(".edgePaths .marker, .arrowhead, .c4-relations .marker").forEach((m) => {
      if (m.tagName.toLowerCase() === "g") {
        m.querySelectorAll("path").forEach((p) => {
          p.style.fill = "none";
          p.style.stroke = line;
        });
        m.querySelectorAll("circle").forEach((c) => {
          c.style.fill = paper;
          c.style.stroke = line;
        });
        return;
      }
      if (m.classList.contains("aggregation") || m.classList.contains("extension")) {
        m.style.fill = paper;
        m.style.stroke = line;
      } else {
        m.style.fill = line;
        m.style.stroke = line;
      }
    });

    // C4 图：节点放在 .c4-elements > g.node 下（不在 .nodes 下），形状用 rect/circle.label-container
    if (role === "c4") {
      svg.querySelectorAll(".c4-elements > .node").forEach((node, i) => {
        const fill = i % 2 === 0 ? a : b;
        const textFill = i % 2 === 0 ? onA : onB;
        node.querySelectorAll("rect, circle").forEach((s) => {
          s.style.fill = fill;
          s.style.stroke = fill;
        });
        setTextFill(node, textFill);
      });
      svg.querySelectorAll(".c4-relation").forEach((rel) => {
        rel.querySelectorAll("path.c4-rel").forEach((p) => {
          p.style.stroke = line;
        });
        rel.querySelectorAll("g.edgeLabel rect").forEach((r) => {
          r.style.fill = paper;
          r.style.stroke = line;
        });
        rel.querySelectorAll("g.edgeLabel text").forEach((t) => {
          t.style.fill = ink;
        });
      });
      svg.querySelectorAll(":scope > text, .title").forEach((t) => {
        t.style.fill = ink;
      });
    }
    svg.querySelectorAll(".edgeLabel").forEach((g) => {
      g.querySelectorAll("rect").forEach((r) => {
        r.style.fill = paper;
        r.style.stroke = "none";
      });
      setTextFill(g, ink);
    });

    // 通用节点交替：流程图、状态图、类图、ER 图等都把图形放在 .nodes > g.node 下
    if (role !== "mindmap" && role !== "pie" && role !== "xychart" && role !== "sequence" && role !== "quadrantChart") {
      const isEr = role === "er";
      const nodes = svg.querySelectorAll(".nodes > g.node");
      nodes.forEach((node, i) => {
        // 状态图起止圆点（[*]）特殊处理：保持纸底 + 线色环/墨点，不整块涂黑
        if (node.querySelector(".state-start, .state-end")) {
          node.querySelectorAll("circle, path, rect").forEach((c) => {
            if (c.classList.contains("end-state-inner")) {
              c.style.fill = line;
              c.style.stroke = line;
            } else {
              c.style.fill = paper;
              c.style.stroke = line;
            }
          });
          return;
        }
        // 空壳 ER 关系标记节点：不要整块涂深
        if (isEr && !node.querySelector(":scope > .outer-path, :scope > text.name")) return;

        const fill = i % 2 === 0 ? a : b;
        const textFill = i % 2 === 0 ? onA : onB;

        const shapes = node.querySelectorAll(
          ":scope > rect:not(.row-rect), :scope > polygon, :scope > circle, :scope > ellipse, :scope > path:not(.divider)"
        );
        let mainPainted = false;
        shapes.forEach((s) => {
          if (s.classList.contains("outer-path") || (!mainPainted && s.getAttribute("fill") !== "none" && !s.classList.contains("divider"))) {
            s.style.fill = fill;
            s.style.stroke = fill;
            mainPainted = true;
          } else {
            s.style.stroke = fill;
            s.style.fill = "none";
          }
        });
        node.querySelectorAll(":scope > line").forEach((l) => {
          l.style.stroke = fill;
        });
        // 分隔线（类图、ER 图字段区横线）用对比色画出来，不能被底色淹没
        node.querySelectorAll(":scope > path.divider, .divider").forEach((d) => {
          d.style.fill = "none";
          d.style.stroke = isEr ? line : textFill;
        });

        if (isEr) {
          // ER：实体标题区在主框（A/B 深块）上，文字用 onA/onB；属性行（row-rect-odd/even）在浅底上，文字用深墨色
          node.querySelectorAll("g.row-rect-odd").forEach((row) => {
            row.querySelectorAll("rect").forEach((r) => {
              r.style.fill = ER_ROW_ODD[mode];
              r.style.stroke = "none";
            });
            setTextFill(row, ER_ROW_INK[mode]);
          });
          node.querySelectorAll("g.row-rect-even").forEach((row) => {
            row.querySelectorAll("rect").forEach((r) => {
              r.style.fill = ER_ROW_EVEN[mode];
              r.style.stroke = "none";
            });
            setTextFill(row, ER_ROW_INK[mode]);
          });
          node.querySelectorAll(":scope > text").forEach((t) => {
            t.style.fill = textFill;
            t.style.color = textFill;
          });
          if (!mainPainted) setTextFill(node, ink);
        } else {
          setTextFill(node, textFill);
        }
      });
    }

    // 四象限图：quadrants 底色与文字、数据点、轴标签、标题统一走纸色灰阶（themeVariables 也给了同款兜底）
    if (role === "quadrantChart") {
      svg.querySelectorAll(".quadrants .quadrant").forEach((q, i) => {
        const bg = i % 2 === 0 ? soft : paper;
        q.querySelectorAll("rect").forEach((r) => {
          r.style.fill = bg;
          r.style.stroke = "none";
        });
        setTextFill(q, ink);
      });
      svg.querySelectorAll(".data-point").forEach((dp) => {
        dp.querySelectorAll("circle").forEach((c) => {
          c.style.fill = a;
          c.style.stroke = paper;
        });
        setTextFill(dp, ink);
      });
      svg.querySelectorAll(".border line").forEach((l) => {
        l.style.stroke = line;
      });
      svg.querySelectorAll(".labels text, .chart-title text, .title text, text").forEach((t) => {
        if (!t.closest(".quadrants") && !t.closest(".data-point")) {
          t.style.fill = ink;
        }
      });
    }

    // 饼图：扇区、扇内百分比与图例项共享同一个 data-id（"slice:名称"），按 data-id 精确配对颜色
    if (role === "pie") {
      const paletteByKey = new Map();
      svg.querySelectorAll(".pieCircle").forEach((s, i) => {
        const fill = i % 2 === 0 ? a : b;
        paletteByKey.set(s.getAttribute("data-id"), fill);
        s.style.fill = fill;
        s.style.opacity = "1";
        s.style.stroke = paper;
      });
      svg.querySelectorAll("text.slice").forEach((t) => {
        const fill = paletteByKey.get(t.getAttribute("data-id")) || a;
        t.style.fill = fill === a ? onA : onB;
      });
      svg.querySelectorAll("g.legend").forEach((g) => {
        const fill = paletteByKey.get(g.getAttribute("data-id")) || a;
        g.querySelectorAll("rect").forEach((r) => {
          r.style.fill = fill;
          r.style.stroke = fill;
        });
        setTextFill(g, ink);
      });
      svg.querySelectorAll(".pieOuterCircle").forEach((c) => {
        c.style.stroke = line;
      });
      svg.querySelectorAll(".pieTitleText").forEach((t) => {
        t.style.fill = ink;
      });
    }

    // 思维导图：按节点自身的 section-n 类交替（section--1 是根节点，section-0 起是分支）
    if (role === "mindmap") {
      svg.querySelectorAll(".mindmap-edges path").forEach((p) => {
        p.style.stroke = line;
      });
      svg.querySelectorAll(".mindmap-node").forEach((n) => {
        const cls = Array.from(n.classList).find((c) => /^section--?\d+$/.test(c));
        let fill = b;
        if (cls === "section--1") {
          fill = a;
        } else if (cls && /^section-\d+$/.test(cls)) {
          fill = Number(cls.slice("section-".length)) % 2 === 0 ? a : b;
        }
        const textFill = fill === a ? onA : onB;
        n.querySelectorAll(".node-bkg").forEach((s) => {
          s.style.fill = fill;
          s.style.stroke = "none";
        });
        n.querySelectorAll(".mindmap-node-label").forEach((t) => {
          t.style.fill = textFill;
        });
        n.querySelectorAll("[class*='node-line']").forEach((l) => {
          l.style.stroke = textFill;
        });
      });
    }

    // 柱线图：柱用 A、折线用 B，坐标轴与文字回墨色/灰线
    if (role === "xychart") {
      svg.querySelectorAll(".background").forEach((r) => {
        r.style.fill = paper;
      });
      svg.querySelectorAll("[class*='bar-plot-'] rect").forEach((r) => {
        const plotMatch = ((r.parentElement && r.parentElement.getAttribute("class")) || "").match(/bar-plot-(\d+)/);
        const barIndex = plotMatch ? Number(plotMatch[1]) : 0;
        const fill = barIndex % 2 === 0 ? a : b;
        r.style.fill = fill;
        r.style.stroke = fill;
      });
      svg.querySelectorAll("[class*='line-plot-']").forEach((group) => {
        const plotMatch = (group.getAttribute("class") || "").match(/line-plot-(\d+)/);
        const lineIndex = plotMatch ? Number(plotMatch[1]) - 1 : 0;
        const strokeColor = lineIndex % 2 === 0 ? b : a;
        group.querySelectorAll("path").forEach((p) => {
          p.style.stroke = strokeColor;
        });
        group.querySelectorAll("circle").forEach((c) => {
          c.style.stroke = strokeColor;
          c.style.fill = strokeColor;
        });
      });
      svg.querySelectorAll(".axis-line path, .axisl-line path, .ticks path").forEach((p) => {
        p.style.stroke = line;
      });
      svg.querySelectorAll("text").forEach((t) => {
        t.style.fill = ink;
      });
    }

    // 甘特图：任务条交替 A/B，文字用对比色（taskText 的 data-id 与 task 矩形一致）
    if (role === "gantt") {
      const taskFillById = new Map();
      svg.querySelectorAll("rect.task").forEach((r, i) => {
        const fill = i % 2 === 0 ? a : b;
        taskFillById.set(r.getAttribute("data-id"), fill);
        r.style.fill = fill;
        r.style.stroke = fill;
      });
      svg.querySelectorAll("text.taskText").forEach((t) => {
        const fill = taskFillById.get(t.getAttribute("data-id")) || a;
        t.style.fill = fill === a ? onA : onB;
      });
      svg.querySelectorAll(".sectionTitle, .titleText, .grid text").forEach((t) => {
        t.style.fill = ink;
      });
    }

    // 时序图：autonumber 编号圆点用 A 块 + onA 字色（默认 signalColor=line 配 onB 对比度不足 4.5）
    if (role === "sequence") {
      svg.querySelectorAll(".sequenceNumberCircle").forEach((c) => {
        c.style.fill = a;
        c.style.stroke = a;
      });
      svg.querySelectorAll(".sequenceNumber").forEach((t) => {
        t.style.fill = onA;
        t.style.color = onA;
      });
    }

    // 时间轴（timeline）：节点块按出现顺序交替 A/B，连接线/轴线统一线色（默认取 cScaleLabel 末槽会与纸面同色）
    if (role === "timeline") {
      svg.querySelectorAll(".timeline-node").forEach((node, i) => {
        const fill = i % 2 === 0 ? a : b;
        const textFill = fill === a ? onA : onB;
        node.querySelectorAll(".node-bkg").forEach((s) => {
          s.style.fill = fill;
          s.style.stroke = fill;
        });
        node.querySelectorAll("line").forEach((l) => {
          l.style.stroke = textFill;
        });
        node.querySelectorAll("text, tspan").forEach((t) => {
          t.style.fill = textFill;
          t.style.color = textFill;
        });
      });
      svg.querySelectorAll(".lineWrapper").forEach((wrap) => {
        wrap.querySelectorAll("line").forEach((l) => {
          l.style.stroke = line;
        });
        wrap.querySelectorAll("path").forEach((p) => {
          p.style.fill = line;
          p.style.stroke = line;
        });
      });
      svg.querySelectorAll(".timeline-title, .section-title, text").forEach((t) => {
        if (!t.closest(".timeline-node")) t.style.fill = ink;
      });
    }

    // 用户旅程图（journey）：段落头/任务卡按 section-type 交替 A/B，表情脸用浅灰底，actor 圆点按 data-id 稳定配色
    if (role === "journey") {
      const actorColors = new Map();
      let actorSeq = 0;
      svg.querySelectorAll("circle[class*='actor-']").forEach((c) => {
        const key = c.getAttribute("data-id") || (c.getAttribute("class") || "").match(/actor-(\d+)/)?.[0] || "";
        if (!actorColors.has(key)) {
          actorColors.set(key, actorSeq++ % 2 === 0 ? a : b);
        }
        const fill = actorColors.get(key);
        c.style.fill = fill;
        c.style.stroke = paper;
      });
      svg.querySelectorAll(".sections .journey-section, .tasks > g[class*='task-type-']").forEach((g) => {
        const idx = g.parentElement ? Array.from(g.parentElement.children).indexOf(g) : 0;
        const fill = idx % 2 === 0 ? a : b;
        const textFill = fill === a ? onA : onB;
        g.querySelectorAll(":scope > rect").forEach((r) => {
          r.style.fill = fill;
          r.style.stroke = line;
        });
        g.querySelectorAll(":scope > text").forEach((t) => {
          t.style.fill = textFill;
          t.style.color = textFill;
        });
      });
      svg.querySelectorAll(".tasks .task-line, .activity line, .activity-line").forEach((l) => {
        l.style.stroke = line;
      });
      svg.querySelectorAll(".face").forEach((c) => {
        c.style.fill = soft;
        c.style.stroke = line;
      });
      svg.querySelectorAll(".eye, .mouth").forEach((s) => {
        s.style.fill = s.tagName === "path" && s.classList.contains("mouth-flat") ? "none" : ink;
        s.style.stroke = ink;
      });
      svg.querySelectorAll(".legend text, .journey-title").forEach((t) => {
        t.style.fill = ink;
        t.style.color = ink;
      });
    }

    // 因果鱼骨图（ishikawa）：主骨/分支线统一线色，鱼头与分支标签盒 A 块 + onA 字色，子标签墨字
    if (role === "ishikawa") {
      svg.querySelectorAll("line.ishikawa-spine, line.ishikawa-branch, line.ishikawa-sub-branch").forEach((l) => {
        l.style.stroke = line;
      });
      svg.querySelectorAll("path.ishikawa-arrow").forEach((p) => {
        p.style.fill = line;
        p.style.stroke = line;
      });
      svg.querySelectorAll("path.ishikawa-head").forEach((p) => {
        p.style.fill = a;
        p.style.stroke = line;
      });
      svg.querySelectorAll("text.ishikawa-head-label").forEach((t) => {
        t.style.fill = onA;
        t.style.color = onA;
      });
      svg.querySelectorAll("g.ishikawa-label-group").forEach((g, i) => {
        const fill = i % 2 === 0 ? a : b;
        g.querySelectorAll("rect.ishikawa-label-box").forEach((r) => {
          r.style.fill = fill;
          r.style.stroke = line;
        });
        g.querySelectorAll("text").forEach((t) => {
          t.style.fill = fill === a ? onA : onB;
          t.style.color = t.style.fill;
        });
      });
      svg.querySelectorAll("g.ishikawa-sub-group text, text.ishikawa-label.align").forEach((t) => {
        t.style.fill = ink;
        t.style.color = ink;
      });
    }

    // 架构图（architecture）：图标底块 #087ebf 蓝底改为 A/B 灰块，图标内部线条按底块对比色同步染色
    //（深色模式下 A 是亮灰块，若保留自带 #fff 白线对比度仅 1.25 会看不见图标）
    if (role === "architecture") {
      const paintIcon = (container, bgFill) => {
        const iconInk = bgFill === a ? onA : onB;
        container.querySelectorAll("g > rect[width='80'], :scope > rect[width='80']").forEach((r) => {
          r.style.fill = bgFill;
          r.style.stroke = bgFill;
        });
        container.querySelectorAll("path, circle, line, polygon, polyline, ellipse, rect").forEach((s) => {
          if (s.getAttribute("width") === "80" && s.getAttribute("height") === "80") return;
          if (s.closest(".architecture-service-label") || s.classList.contains("node-bkg")) return;
          const strokeAttr = s.getAttribute("stroke");
          const fillAttr = s.getAttribute("fill");
          if (strokeAttr && strokeAttr !== "none") s.style.stroke = iconInk;
          if (fillAttr === "#fff" || fillAttr === "#ffffff" || fillAttr === "white") s.style.fill = iconInk;
        });
        // 图标内的文字型符号（如未知图标的 "?" 或自定义文字图标）同样按底块对比色染色，排除服务/分组标签
        container.querySelectorAll("text, tspan").forEach((t) => {
          if (t.closest(".architecture-service-label") || t.classList.contains("architecture-service-label")) return;
          t.style.fill = iconInk;
          t.style.color = iconInk;
        });
      };
      svg.querySelectorAll(".architecture-service").forEach((svc, i) => {
        const fill = i % 2 === 0 ? a : b;
        paintIcon(svc, fill);
        setTextFill(svc.querySelector(".architecture-service-label") || svc, ink);
      });
      svg.querySelectorAll(".architecture-group").forEach((grp, i) => {
        const fill = i % 2 === 0 ? a : b;
        const iconWrap = grp.querySelector(":scope > g");
        if (iconWrap && iconWrap.querySelector("rect[width='80']")) paintIcon(iconWrap, fill);
        const label = grp.querySelector(".architecture-service-label");
        if (label) setTextFill(label, ink);
      });
      svg.querySelectorAll(".architecture-group > rect.node-bkg").forEach((r) => {
        r.style.fill = "none";
        r.style.stroke = line;
      });
      svg.querySelectorAll(".architecture-edges path.edge").forEach((p) => {
        p.style.stroke = line;
      });
      svg.querySelectorAll(".architecture-edges polygon.arrow").forEach((p) => {
        p.style.fill = line;
        p.style.stroke = line;
      });
    }

    // 矩形树图（treemap）：分组底纸色/soft、叶子块 A/B 交替、文字对比色（覆盖 cScale 自动色）
    if (role === "treemap") {
      svg.querySelectorAll("rect.treemapSection").forEach((r, i) => {
        const bg = i % 2 === 0 ? soft : paper;
        r.style.fill = bg;
        r.style.fillOpacity = "1";
        r.style.stroke = line;
      });
      svg.querySelectorAll(".treemapSectionHeader").forEach((r) => {
        r.style.fill = "none";
        r.style.stroke = "none";
      });
      svg.querySelectorAll("text.treemapSectionLabel, text.treemapSectionValue").forEach((t) => {
        t.style.fill = ink;
        t.style.color = ink;
      });
      svg.querySelectorAll("g.treemapLeafGroup").forEach((g, i) => {
        const fill = i % 2 === 0 ? a : b;
        const textFill = fill === a ? onA : onB;
        g.querySelectorAll("rect.treemapLeaf").forEach((r) => {
          r.style.fill = fill;
          r.style.fillOpacity = "1";
          r.style.stroke = paper;
        });
        g.querySelectorAll("text").forEach((t) => {
          t.style.fill = textFill;
          t.style.color = textFill;
        });
      });
      svg.querySelectorAll("text[class*='title' i], .treemap-title").forEach((t) => {
        if (!t.closest(".treemapSection") && !t.closest(".treemapLeafGroup")) t.style.fill = ink;
      });
    }

    // 雷达图（radar）：曲线/图例色块用 A/B 交替，网格线用线色并降透明度
    if (role === "radar") {
      svg.querySelectorAll("path[class*='radarCurve-']").forEach((p) => {
        const m = (p.getAttribute("class") || "").match(/radarCurve-(\d+)/);
        const idx = m ? Number(m[1]) : 0;
        const color = idx % 2 === 0 ? a : b;
        p.style.fill = color;
        p.style.fillOpacity = "0.35";
        p.style.stroke = color;
        svg.querySelectorAll(`rect.radarLegendBox-${idx}`).forEach((r) => {
          r.style.fill = color;
          r.style.fillOpacity = "1";
          r.style.stroke = color;
        });
      });
      svg.querySelectorAll("circle.radarGraticule").forEach((c) => {
        c.style.fill = "none";
        c.style.stroke = line;
        c.style.strokeOpacity = "0.45";
      });
      svg.querySelectorAll("line.radarAxisLine").forEach((l) => {
        l.style.stroke = line;
      });
      svg.querySelectorAll("text.radarAxisLabel, text.radarLegendText, text").forEach((t) => {
        t.style.fill = ink;
      });
    }

    // Cynefin 图：按 data-id 恢复棋盘交替底色（complex/chaotic = soft，complicated/clear = paper）并压掉 0.4 透明度
    if (role === "cynefin") {
      svg.querySelectorAll("rect.cynefinDomain").forEach((r) => {
        const id = r.getAttribute("data-id");
        r.style.fill = id === "complex" || id === "chaotic" ? soft : paper;
        r.style.fillOpacity = "1";
      });
      svg.querySelectorAll("g.cynefin-items > g").forEach((g, i) => {
        const fill = i % 2 === 0 ? paper : soft;
        g.querySelectorAll("rect.cynefinItem").forEach((r) => {
          r.style.fill = fill;
          r.style.fillOpacity = "1";
          r.style.stroke = line;
        });
        setTextFill(g, ink);
      });
      svg.querySelectorAll(".cynefinBoundary, .cynefinConfusion").forEach((s) => {
        s.style.stroke = line;
      });
      svg.querySelectorAll(".cynefinConfusion").forEach((p) => {
        p.style.fill = soft;
        p.style.fillOpacity = "1";
        p.style.stroke = line;
      });
      svg.querySelectorAll(".cynefinCliff").forEach((p) => {
        p.style.stroke = a;
      });
      svg.querySelectorAll(".cynefinArrowLine").forEach((p) => {
        p.style.stroke = line;
      });
      svg.querySelectorAll(".cynefinArrowHead").forEach((p) => {
        p.style.fill = line;
        p.style.stroke = line;
      });
      setTextFill(svg, ink);
    }

    // 桑基图（sankey）：连线默认是 Tableau 彩色 linearGradient，把渐变 stop 改为 B→A 灰阶过渡；
    // 默认 mix-blend-mode:multiply 在深色纸面上会让连接带近乎隐形，改为 normal 并给适当不透明度
    if (role === "sankey") {
      svg.querySelectorAll("path").forEach((p) => {
        if (p.style.stroke && p.style.stroke.includes("url(")) {
          p.style.mixBlendMode = "normal";
        }
      });
      svg.querySelectorAll("linearGradient").forEach((grad) => {
        const stops = Array.from(grad.querySelectorAll("stop"));
        stops.forEach((s, i) => {
          const color = stops.length <= 1 || i === stops.length - 1 ? a : b;
          s.setAttribute("stop-color", color);
          s.style.stopColor = color;
        });
      });
      svg.querySelectorAll("rect").forEach((r, i) => {
        // 节点条：排除连接区域背景框（若 fill 非 url 且 width/height 很小则是节点）
        if (r.closest(".nodes") || r.getAttribute("class")?.includes("node")) {
          r.style.fill = i % 2 === 0 ? a : b;
        }
      });
      setTextFill(svg, ink);
    }

    // 状态图复合状态外框：保持 :scope > 只取各 cluster 自己的直属部件（当前扁平兄弟 DOM 与未来嵌套 DOM 均适用），
    // 内联保证标题条 soft 底 + 墨字、内区纸色底
    if (role === "stateDiagram" || role === "state") {
      svg.querySelectorAll("g.statediagram-cluster, g.clusters > g").forEach((c) => {
        c.querySelectorAll(":scope > rect.outer").forEach((r) => {
          r.style.fill = soft;
          r.style.stroke = line;
        });
        c.querySelectorAll(":scope > rect.inner").forEach((r) => {
          r.style.fill = paper;
          r.style.stroke = line;
        });
        c.querySelectorAll(":scope > text.cluster-label").forEach((t) => {
          t.style.fill = ink;
          t.style.color = ink;
        });
      });
    }
  }

  function resetRenderedElement(el) {
    const attr = el.getAttribute("data-original-content");
    const content = attr !== null ? attr : sourceByElement.get(el);
    el.classList.remove("mermaid-rendered");
    el.removeAttribute("data-processed");
    if (content && content.trim()) {
      el.textContent = content;
    } else if (el.querySelector("svg, .mermaid-error")) {
      // 极端兜底：源码完全丢失但残留了外部 SVG/错误框，清空 innerHTML 避免永远被 !querySelector('svg') 跳过
      el.innerHTML = "";
    }
  }

  function getDiagramContainers() {
    return Array.from(document.querySelectorAll(MERMAID_SELECTOR));
  }

  /**
   * 仅当容器里仍是纯文本源码（不含 SVG 或 .mermaid-error 元素）时才记录 data-original-content，
   * 防止外部自动 run() 写入的错误 SVG 被误当成源码保存。
   * 注意：不根据文本内容子串判断——合法图表标签里完全可能包含 "Syntax error in text" 等字样。
   */
  function storeOriginalContent(root) {
    let nodes;
    if (root && root.nodeType === 1) {
      nodes = [root, ...root.querySelectorAll(MERMAID_SELECTOR)];
    } else {
      nodes = getDiagramContainers();
    }
    for (const el of nodes) {
      if (!el.matches || !el.matches(MERMAID_SELECTOR)) continue;
      if (el.hasAttribute("data-original-content")) continue;
      const text = (el.textContent || "").trim();
      if (!text || el.querySelector("svg, .mermaid-error")) continue;
      el.setAttribute("data-original-content", text);
      sourceByElement.set(el, text);
    }
  }

  /**
   * 恢复被 Mermaid 模块默认实例的自动 run() 触碰过、但没走本站渲染流程的元素
   * （带 data-processed 或渲染出了未带 mermaid-rendered 标记的 svg）。
   */
  function recoverUnmanagedDiagrams() {
    storeOriginalContent();
    getDiagramContainers().forEach((el) => {
      if (el.classList.contains("mermaid-rendered")) return;
      if (el.hasAttribute("data-processed") || el.querySelector("svg")) {
        resetRenderedElement(el);
      }
    });
  }

  async function renderMermaidDiagrams() {
    if (isRendering) {
      pendingRender = true;
      return;
    }
    // 先检查页面是否有 mermaid 图，没有则直接返回 —— 避免首页等无图页面白加载 Mermaid
    if (getDiagramContainers().length === 0) return;

    isRendering = true;

    try {
      if (!mermaidApi) {
        await loadMermaid();
      }
      // loadMermaid 期间若有外部自动 run() 触碰过元素，先恢复源码再交给本站渲染
      recoverUnmanagedDiagrams();
      storeOriginalContent();

      const mermaid = mermaidApi;
      // 渲染批次开始时记录主题；若批次中途用户切了深浅色，结束时再统一补一次重绘
      const dark = document.documentElement.classList.contains("dark");
      const fontFamily = getResolvedFontFamily();

      // 单批次渲染：跳过已渲染、已有 svg、已标记语法错误的容器（语法错误不随切主题无限重试）
      const elements = getDiagramContainers().filter(
        (el) => el && !el.classList.contains("mermaid-rendered") && !el.hasAttribute("data-mermaid-failed") && !el.querySelector("svg")
      );
      if (elements.length === 0) {
        const currentDarkNow = document.documentElement.classList.contains("dark");
        if (currentDarkNow !== dark) pendingRender = true;
        return;
      }
      mermaid.initialize(getBaseConfig(dark, fontFamily));

      await Promise.all(
        elements.map(async (element, index) => {
          const graphDefinition =
            element.getAttribute("data-original-content") || sourceByElement.get(element) || element.textContent.trim();
          if (!graphDefinition || element.classList.contains("mermaid-rendered")) return;
          if (!element.hasAttribute("data-original-content")) {
            element.setAttribute("data-original-content", graphDefinition);
          }
          sourceByElement.set(element, graphDefinition);

          const id = `mermaid-${Date.now()}-${renderSeq++}-${index}`;
          try {
            const { svg } = await mermaid.render(id, graphDefinition);
            // 渲染完成后再次确认：若元素已脱离文档，或已被更新的批次渲染过，则丢弃本次旧结果
            if (!element.isConnected || element.classList.contains("mermaid-rendered")) return;
            element.innerHTML = svg;
            element.removeAttribute("data-mermaid-failed");
            element.classList.add("mermaid-rendered");
            try {
              applyGrayscaleStyling(element, dark, fontFamily);
            } catch (styleError) {
              // 染色异常不影响已渲染好的 SVG 本体（基础灰阶仍由 themeVariables 保证）
              console.warn("Mermaid grayscale styling failed:", styleError);
            }
          } catch (error) {
            if (!element.isConnected || element.classList.contains("mermaid-rendered")) return;
            console.error("Mermaid render error:", error);
            element.setAttribute("data-mermaid-failed", "true");
            const summary = error && (error.shortMessage || error.message) ? (error.shortMessage || error.message) : String(error);
            element.innerHTML = `<div class="mermaid-error">Failed to render diagram: ${escapeHtml(summary)}</div>`;
          }
        })
      );

      // 批次中途主题发生了变化（在途图是用旧 dark 染色的）→ 重置已渲染成功的图再跑一轮
      const currentDark = document.documentElement.classList.contains("dark");
      if (currentDark !== dark) {
        getDiagramContainers().forEach((el) => {
          if (el.classList.contains("mermaid-rendered")) resetRenderedElement(el);
        });
        pendingRender = true;
      }
    } catch (error) {
      console.error("Mermaid initialization error:", error);
    } finally {
      isRendering = false;
      // 只在显式有后续请求（切页/切主题/批次中主题变化）时才继续下一批；
      // 语法错误的图（含 data-mermaid-failed）不会触发无限重试。
      if (pendingRender) {
        pendingRender = false;
        renderMermaidDiagrams();
      }
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function loadMermaid() {
    if (mermaidApi) return Promise.resolve(mermaidApi);
    if (mermaidLoadPromise) return mermaidLoadPromise;

    // 加载官方自托管 ESM 构建（位于版本化目录 /mermaid/<version>/ 下，内部按 import.meta.url 定位 chunks/）。
    //
    // 注意两点：
    // 1) ESM 入口顶层会构造一个默认实例并 setCdn(true)，若 readyState==='complete' 会在微任务里自动调内部 run()
    //    扫描页面 `.mermaid`。它扫描时模块尚未 import 完，站点配置未生效，若碰到容器就会写入 NOT_LOADED 错误 SVG
    //    并打上 data-processed。因此在 import 期间用临时 MutationObserver 同步摘掉所有新出现容器的 mermaid 类
    //    （站点样式挂在 data-mermaid 上，摘类不影响容器外观），导入结束后统一恢复类名并 recoverUnmanagedDiagrams 兜底。
    // 2) 本站渲染统一走官方 createMermaid() 创建的独立实例（不参与自动 run()、不写全局 window.mermaid），
    //    从根上避免外部自动渲染与 Swup 切页/主题切换交错。
    const stripped = new Set();
    const stripClass = (root) => {
      const list = root && root.nodeType === 1
        ? [root, ...root.querySelectorAll("div.mermaid")]
        : Array.from(document.querySelectorAll("div.mermaid"));
      for (const el of list) {
        if (!el.classList.contains("mermaid")) continue;
        el.classList.remove("mermaid");
        stripped.add(el);
      }
    };
    storeOriginalContent();
    stripClass();
    const loadObserver = new MutationObserver((mutations) => {
      for (const m of mutations) {
        m.addedNodes.forEach((node) => {
          if (node.nodeType === 1) {
            storeOriginalContent(node);
            stripClass(node);
          }
        });
      }
    });
    loadObserver.observe(document.documentElement, { childList: true, subtree: true });

    mermaidLoadPromise = import(MERMAID_ENTRY_URL)
      .then((mod) => {
        // 先关掉模块默认实例的 startOnLoad：它在 readyState==='interactive' 时会把自动 run() 挂到 window 'load' 事件上，
        // 若只初始化 createMermaid 的新实例，默认实例的 load 监听仍会在窗口 load 时把 div.mermaid 重染成默认彩色。
        const defaultApi = mod.default || mod;
        defaultApi.initialize({ startOnLoad: false });
        const api = typeof mod.createMermaid === "function" ? mod.createMermaid() : defaultApi;
        api.initialize(getBaseConfig(document.documentElement.classList.contains("dark"), getResolvedFontFamily()));
        try {
          // 移除 ESM 入口自动挂到 window.mermaid 的默认实例，避免第三方脚本误调 window.mermaid.run() 覆盖灰阶渲染
          if (window.mermaid === defaultApi) delete window.mermaid;
        } catch (_) {}
        mermaidApi = api;
        return api;
      })
      .finally(() => {
        loadObserver.disconnect();
        // 断开前可能还有未派发的记录，同步再扫一次确保类名恢复完整
        loadObserver.takeRecords();
        for (const el of stripped) {
          if (el.isConnected) el.classList.add("mermaid");
        }
        recoverUnmanagedDiagrams();
      })
      .catch((err) => {
        // 失败后允许下次重试
        mermaidLoadPromise = null;
        throw err;
      });
    return mermaidLoadPromise;
  }

  function setupThemeObserver() {
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "attributes" && mutation.attributeName === "class") {
          const oldClassList = (mutation.oldValue || "").split(/\s+/);
          const wasDark = oldClassList.indexOf("dark") !== -1;
          const isDark = document.documentElement.classList.contains("dark");
          if (wasDark !== isDark && mermaidApi) {
            getDiagramContainers().forEach((el) => {
              if (el.classList.contains("mermaid-rendered")) resetRenderedElement(el);
            });
            renderMermaidDiagrams();
          }
        }
      }
    });

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
      attributeOldValue: true,
    });
  }

  function setupSwupObserver() {
    const rerender = () => {
      storeOriginalContent();
      renderMermaidDiagrams();
    };

    let bound = false;
    const bind = () => {
      if (bound || !window?.swup?.hooks) return;
      bound = true;
      // content:replace（默认普通钩子，在换入新 HTML 后、content:scroll 等待字体前触发）立即存源码：
      // 让 data-original-content 在最早时机固化，杜绝后续任何竞态把非源码写进属性。
      window.swup.hooks.on("content:replace", () => storeOriginalContent());
      // Use Swup 4 hooks API (@swup/astro fires page:view, not swup:contentReplaced)
      window.swup.hooks.on("page:view", rerender);
    };
    bind();
    if (!bound) {
      // Swup 4 不派发 swup:enable 事件：短轮询兜底 Swup 延迟初始化的情况，15s 后停止轮询
      const timer = setInterval(() => {
        bind();
        if (bound) clearInterval(timer);
      }, 200);
      setTimeout(() => clearInterval(timer), 15000);
    }
  }

  function init() {
    storeOriginalContent();
    renderMermaidDiagrams();
    setupThemeObserver();
    setupSwupObserver();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
