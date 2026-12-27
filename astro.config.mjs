import fs from "node:fs";
import path from "node:path";
import { unified } from "@astrojs/markdown-remark";
import sitemap from "@astrojs/sitemap";
import svelte from "@astrojs/svelte";
import { pluginCollapsibleSections, pluginCollapsibleSectionsTexts } from "@expressive-code/plugin-collapsible-sections";
import { pluginLineNumbers } from "@expressive-code/plugin-line-numbers";
import swup from "@swup/astro";
import tailwindcss from "@tailwindcss/vite";
import expressiveCode from "astro-expressive-code";
import icon from "astro-icon";
import { defineConfig } from "astro/config";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypeComponents from "rehype-components"; /* Render the custom directive content */
import rehypeKatex from "rehype-katex";
import rehypeSlug from "rehype-slug";
// remark-directive 锁在 3.x：4.0 起指令名允许以数字开头，正文里 22:47:52、4.5:1 这类
// 「冒号 + 数字」会被解析成行内指令，渲染成空元素
import remarkDirective from "remark-directive"; /* Handle directives */
import remarkGithubAdmonitionsToDirectives, { DEFAULT_MAPPING } from "remark-github-admonitions-to-directives";
import remarkMath from "remark-math";
import remarkSectionize from "remark-sectionize";
import { expressiveCodeConfig } from "./src/config.ts";
import { pluginLanguageBadge } from "./src/plugins/expressive-code/language-badge.ts";
import { AdmonitionComponent } from "./src/plugins/rehype-component-admonition.mjs";
import { GithubCardComponent } from "./src/plugins/rehype-component-github-card.mjs";
import { parseDirectiveNode } from "./src/plugins/remark-directive-rehype.js";
import { rehypeImageCaption } from "./src/plugins/rehype-image-caption.mjs";
import { rehypeLazyImages } from "./src/plugins/rehype-lazy-images.mjs";
import { remarkExcerpt } from "./src/plugins/remark-excerpt.js";
import { remarkDetectMath } from "./src/plugins/remark-detect-math.mjs";
import { remarkReadingTime } from "./src/plugins/remark-reading-time.mjs";
import { remarkMermaid } from "./src/plugins/remark-mermaid.js";
import { remarkNormalizeHeadings } from "./src/plugins/remark-normalize-headings.mjs";
import { rehypeMermaid } from "./src/plugins/rehype-mermaid.mjs";
import { remarkMathGraph } from "./src/plugins/remark-mathgraph.js";
import { pluginCustomCopyButton } from "./src/plugins/expressive-code/custom-copy-button.js";

// 修复 Shiki 4.8.2 的索引遗漏：elixir 语法把 elixir-heex 声明为懒加载嵌入语言，
// 语法文件 dist/langs/elixir-heex.mjs 也存在，但 shiki/langs 的 bundledLanguages 表里漏了这个键。
// 只要文章里出现 ```markdown 代码块（如 Demo.md），Expressive Code 递归加载 markdown → elixir → elixir-heex
// 时就会因索引查不到而打印 WARN。把 elixir-heex 显式放进 langs 即可正常注册并消除警告。
// 依赖 Node >=22.12 的 require(esm)（package.json engines 已要求 >=22.23.4）；
// 若未来 shiki 改内部目录导致读取失败，降级为不注入该语言（仅恢复嵌入高亮警告），不阻断整站构建。
let elixirHeexLangs = [];
try {
	const astroConfigRequire = createRequire(import.meta.url);
	const ecRequire = createRequire(astroConfigRequire.resolve("astro-expressive-code"));
	const coreRequire = createRequire(ecRequire.resolve("@expressive-code/core"));
	const shikiPkgDir = dirname(createRequire(coreRequire.resolve("@expressive-code/plugin-shiki")).resolve("shiki/package.json"));
	const elixirHeexLangExport = astroConfigRequire(join(shikiPkgDir, "dist", "langs", "elixir-heex.mjs"));
	const rawLangs = elixirHeexLangExport.default ?? elixirHeexLangExport;
	elixirHeexLangs = Array.isArray(rawLangs) ? rawLangs : [rawLangs];
} catch (err) {
	console.warn("[config] Failed to preload shiki elixir-heex grammar, skipping custom lang:", err?.message || err);
}

// 折叠代码段的摘要走中文（插件默认是 “X collapsed lines”）
pluginCollapsibleSectionsTexts.addLocale("zh-CN", { collapsedLines: "{lineCount} 行已折叠" });

// 语法 token 的饱和度降到一半左右，保留色相区分；亮度不变，随后由 EC 的
// minSyntaxHighlightingColorContrast 兜底。EC 0.44 的 applyHueAndChromaAdjustments()
// 只遍历 workbench 颜色（背景 / 链接 / 选区等），不会改 tokenColors，所以 token 色
// 在 customizeTheme 里单独处理。
function halfSaturation(hex) {
	if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
	const n = Number.parseInt(hex.slice(1), 16);
	const r = (n >> 16) & 255;
	const g = (n >> 8) & 255;
	const b = n & 255;
	const rn = r / 255;
	const gn = g / 255;
	const bn = b / 255;
	const max = Math.max(rn, gn, bn);
	const min = Math.min(rn, gn, bn);
	const l = (max + min) / 2;
	let h = 0;
	let s = 0;
	if (max !== min) {
		const d = max - min;
		s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
		if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
		else if (max === gn) h = (bn - rn) / d + 2;
		else h = (rn - gn) / d + 4;
		h *= 60;
	}
	s *= 0.5;
	const channel = (p, q, t) => {
		let tt = t;
		if (tt < 0) tt += 1;
		if (tt > 1) tt -= 1;
		if (tt < 1 / 6) return p + (q - p) * 6 * tt;
		if (tt < 1 / 2) return q;
		if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
		return p;
	};
	let rr;
	let gg;
	let bb;
	if (s === 0) {
		rr = gg = bb = l;
	} else {
		const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
		const p = 2 * l - q;
		const hn = h / 360;
		rr = channel(p, q, hn + 1 / 3);
		gg = channel(p, q, hn);
		bb = channel(p, q, hn - 1 / 3);
	}
	const toHex = (v) =>
		Math.round(v * 255)
			.toString(16)
			.padStart(2, "0");
	return `#${toHex(rr)}${toHex(gg)}${toHex(bb)}`;
}

function desaturateSyntaxColors(theme) {
	for (const setting of theme.settings) {
		const foreground = setting.settings?.foreground;
		if (foreground) setting.settings.foreground = halfSaturation(foreground);
	}
	return theme;
}

// [theme-export derive] 读取仓库根目录 .env（KEY=VALUE 行）；优先级：进程环境变量 > .env > 默认值
function readDotEnv(file) {
	const out = {};
	try {
		const raw = fs.readFileSync(path.resolve(process.cwd(), file), "utf8");
		for (const line of raw.split(/\r?\n/)) {
			const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
			if (!m) continue;
			let value = m[2].trim();
			if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
				value = value.slice(1, -1);
			}
			out[m[1]] = value;
		}
	} catch {
		/* 没有 .env 文件时忽略 */
	}
	return out;
}
const dotEnv = readDotEnv(".env");
const envValue = (key, fallback = "") => process.env[key] || dotEnv[key] || fallback;

// https://astro.build/config
export default defineConfig({
	site: envValue("SITE_URL", "https://example.com"),
	base: "/",
	trailingSlash: "always",
	// Astro v7 默认 compressHTML 改为 'jsx'，这里保留 v6 的 true 行为避免影响布局
	compressHTML: true,
	build: {
		// 样式改为按需内联：Astro 只内联 <4KB 的小样式表，大样式表输出为外链 CSS。
		// 原来设成 "always" 是为了消灭渲染阻塞请求链，但在本项目用 Swup 做 SPA 的前提下，
		// 全内联意味着每次切页面都要重新下载整份样式（实测单页 HTML 399KB，其中 264KB 是内联 CSS），
		// 而且 Swup 必须等完整 HTML 到手才能替换内容 —— 这是切页面卡顿的主因。
		// 外链 CSS 可被浏览器缓存，首屏之后切页面几乎零样式开销。
		inlineStylesheets: "auto",
	},
	devToolbar: {
		enabled: false,
	},
	integrations: [
		swup({
			theme: false,
			animationClass: "transition-swup-", // see https://swup.js.org/options/#animationselector
			// the default value `transition-` cause transition delay
			// when the Tailwind class `transition-all` is used
			containers: ["#swup-container"],
			smoothScrolling: true,
			cache: true,
			// hover 预取下一页 HTML，慢网络下点击时大概率已在缓存中（依赖 cache: true）
			preload: true,
			accessibility: true,
			updateHead: false,
			updateBodyClass: false,
			globalInstance: true,
			// 立即初始化，不等待 window.load —— 线上被外部资源（clarity/ghchart/umami）阻塞 load，
			// 默认 loadOnIdle 会导致 swup 永不初始化、所有导航都变成整页刷新
			loadOnIdle: false,
		}),
		icon({
			// 上游遗留的伪键 "preprocess: vitePreprocess()," 已删（astro-icon 对已安装的
			// @iconify-json/* 本就按 ["*"] 全量加载，此 include 各键均为冗余声明）
			include: {
				"fa6-brands": ["*"],
				"fa6-regular": ["*"],
				"fa6-solid": ["*"],
			},
		}),
		expressiveCode({
			shiki: {
				langs: elixirHeexLangs,
			},
			// 浅色模式用 min-dark、深色模式用 github-dark-dimmed：代码块在两种页面里都是
			// 深色墨块（--code-bg），浅底语法主题会不可读。切换由 html.dark 驱动（含「跟随系统」），
			// 不再使用 prefers-color-scheme 媒体查询。
			themes: [expressiveCodeConfig.theme, expressiveCodeConfig.darkTheme],
			customizeTheme: desaturateSyntaxColors,
			// 要求：默认文字 / 其它 token ≥ 4.5:1；注释只要求 3:1，但统一抬到 4.5 更稳。
			minSyntaxHighlightingColorContrast: 4.5,
			defaultLocale: "zh-CN",
			useDarkModeMediaQuery: false,
			themeCssSelector: (theme) => (theme.name === expressiveCodeConfig.darkTheme ? ".dark" : false),
			plugins: [
				pluginCollapsibleSections(),
				pluginLineNumbers(),
				pluginLanguageBadge(),
				pluginCustomCopyButton()
			],
			defaultProps: {
				wrap: true,
				overridesByLang: {
					'shellsession': {
						showLineNumbers: false,
					},
				},
			},
			styleOverrides: {
				codeBackground: "var(--code-bg)",
				codeForeground: "var(--code-ink)",
				borderRadius: "0",
				borderWidth: "1px",
				borderColor: "var(--line)",
				codeFontSize: "0.875rem",
				codeFontFamily: "var(--font-mono)",
				codeLineHeight: "1.7",
				codePaddingBlock: "20px",
				codePaddingInline: "22px",
				uiFontFamily: "var(--font-ui)",
				uiFontSize: "12px",
				uiLineHeight: "1.6",
				gutterForeground: "var(--faint)",
				gutterHighlightForeground: "var(--muted)",
				gutterBorderColor: "transparent",
				gutterBorderWidth: "0",
				frames: {
					shadowColor: "transparent",
					frameBoxShadowCssValue: "none",
					editorBackground: "var(--code-bg)",
					editorTabBarBackground: "var(--code-bg)",
					editorTabBarBorderColor: "var(--line)",
					editorTabBarBorderBottomColor: "transparent",
					editorTabBorderRadius: "0",
					editorActiveTabBackground: "transparent",
					editorActiveTabForeground: "var(--muted)",
					editorActiveTabBorderColor: "transparent",
					editorActiveTabIndicatorHeight: "0",
					editorActiveTabIndicatorTopColor: "transparent",
					editorActiveTabIndicatorBottomColor: "transparent",
					terminalBackground: "var(--code-bg)",
					terminalTitlebarBackground: "var(--code-bg)",
					terminalTitlebarForeground: "var(--muted)",
					terminalTitlebarBorderBottomColor: "transparent",
					terminalTitlebarDotsForeground: "var(--muted)",
					terminalTitlebarDotsOpacity: "0"
				},
				textMarkers: {
					delHue: 0,
					insHue: 180,
					markHue: 250
				}
			},
			frames: {
				showCopyToClipboardButton: false,
			}
		}),
        svelte(),
		sitemap(),
	],
	markdown: {
		// Astro v7 默认改用 Sätteri 处理器，此处通过 unified() 保留原有 remark/rehype 管线
		processor: unified({
			remarkPlugins: [
				// 正文最高一级统一为 H2；必须早于 remarkSectionize
				remarkNormalizeHeadings,
				remarkMath,
				remarkReadingTime,
				remarkExcerpt,
				// 插件 v1 把 IMPORTANT → warning、CAUTION → danger（站点无 danger 组件，会输出裸 <danger>），
				// v2 默认改成 info / danger（站点同样不认）。站点的提示块组件支持 important / caution，
				// 这里把它们映射到 important / caution，其余沿用 DEFAULT_MAPPING。
				[
					remarkGithubAdmonitionsToDirectives,
					{ mapping: { ...DEFAULT_MAPPING, IMPORTANT: "important", CAUTION: "caution" } },
				],
				remarkDirective,
				remarkMermaid,
				remarkMathGraph,
				// 必须在 remarkMath 之后：据此标记 frontmatter.hasMath，
				// 供文章模板按需加载 katex.css（全站只有 2/45 页真正用到公式）
				remarkDetectMath,
				remarkSectionize,
				parseDirectiveNode,
			],
			rehypePlugins: [
			rehypeImageCaption,
				rehypeLazyImages,
			rehypeKatex,
			rehypeSlug,
			rehypeMermaid,
			[
				rehypeComponents,
				{
					components: {
						github: GithubCardComponent,
						note: (x, y) => AdmonitionComponent(x, y, "note"),
						tip: (x, y) => AdmonitionComponent(x, y, "tip"),
						important: (x, y) => AdmonitionComponent(x, y, "important"),
						caution: (x, y) => AdmonitionComponent(x, y, "caution"),
						warning: (x, y) => AdmonitionComponent(x, y, "warning"),
					},
				},
			],
			[
				rehypeAutolinkHeadings,
				{
					behavior: "append",
					properties: {
						className: ["anchor"],
					},
					content: {
						type: "element",
						tagName: "span",
						properties: {
							className: ["anchor-icon"],
							"data-pagefind-ignore": true,
						},
						children: [
							{
								type: "text",
								value: "#",
							},
						],
					},
				},
			],
		],
		}),
	},
	vite: {
		plugins: [tailwindcss()],
		build: {
			// Vite 8 默认用 lightningcss 压缩 CSS，对 stylus 编译产物校验过严导致构建失败
			// 切回 esbuild 保持与 Astro 6 一致的压缩行为
			cssMinify: "esbuild",
			rollupOptions: {
				onwarn(warning, warn) {
					// temporarily suppress this warning
					if (
						warning.message.includes("is dynamically imported by") &&
						warning.message.includes("but also statically imported by")
					) {
						return;
					}
					warn(warning);
				},
			},
		},
		optimizeDeps: {
			include: [
				"@swup/astro/serialise",
				"@swup/astro/idle",
				"@swup/astro/client/Swup",
				"@swup/astro/client/SwupA11yPlugin",
				"@swup/astro/client/SwupPreloadPlugin",
				"@swup/astro/client/SwupScrollPlugin",
				"@swup/astro/client/SwupHeadPlugin",
				"@swup/astro/client/SwupScriptsPlugin",
			],
		},
		// 统一认证平台域名（SSR frontmatter 与客户端脚本均可 import.meta.env 取用）。
		// Functions 侧常量在 functions/lib/auth-session.ts 的 AUTH_ORIGIN，两处需同步改。
		define: {
			"import.meta.env.PUBLIC_AUTH_ORIGIN": JSON.stringify(envValue("PUBLIC_AUTH_ORIGIN", "")),
		},
	},
});
