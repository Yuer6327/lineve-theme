/**
 * 按页样式表守卫 + 空闲批量预取(原 Layout.astro 内联脚本外置:幂等守卫脚本原本随每份 HTML
 * 重复传输 ~7.5KB,外链后走 /js/* 缓存;沿用 Weather.astro 外链化先例)。
 * 由 Layout 以 <script src="/js/page-css-guard.js" defer> 加载,katex 地址经 window.__katexHref 传入。
 * 语义注意:本文件是 classic 外链脚本,SwupScriptsPlugin(head:true,body:true)每次切页都会
 * 重新执行它;真正保证"只初始化一次"的是下方 __pageCssGuardReady 守卫,勿删(2026-11 审查更正)。
 */
			(function () {
				if (window.__pageCssGuardReady) return;
				window.__pageCssGuardReady = true;

				// 幂等注入：同一 URL 只加一次（含服务端已输出的那些）
				// 用 setAttribute 而不是 .href，是为了和上面的 getAttribute 对称；
				// 并同时比较"解析后的绝对地址"，避免相对/绝对写法不同导致重复注入。
				function cssAlreadyPresent(href) {
					var links = document.querySelectorAll('link[rel="stylesheet"]');
					for (var i = 0; i < links.length; i++) {
						var raw = links[i].getAttribute("href");
						if (!raw) continue;
						if (raw === href) return true;
						try {
							if (links[i].href === new URL(href, location.href).href) return true;
						} catch (e) {
							/* 忽略无法解析的 href */
						}
					}
					return false;
				}

				function ensureCss(href) {
					if (!href) return;
					if (cssAlreadyPresent(href)) return;
					var link = document.createElement("link");
					link.rel = "stylesheet";
					link.setAttribute("href", href);
					document.head.appendChild(link);
				}

				// 从一段 HTML（预取到的下一页）里取出所有 /_astro/*.css 引用
				function ensureCssFromHtml(html) {
					if (!html) return;
					var re = /href="(\/_astro\/[^"]+\.css)"/g;
					var m;
					while ((m = re.exec(html))) ensureCss(m[1]);
				}

				function onPageView() {
					// KaTeX 样式表在 head，切页后不会被应用；内容里真的出现公式时才注入
					if (document.querySelector(".katex, .katex-display")) ensureCss(window.__katexHref);
				}

				function onPagePreload(visit, args) {
					// args.page 由 Swup 预取插件的默认处理器填入（fetchPage 的结果）
					var page = args && args.page;
					ensureCssFromHtml(page && page.html);
				}

				/*
					后台静默预取（idle prefetch）—— 主动、渐进式，但不碰首屏。
					Swup 原生只在 hover/触摸/聚焦链接时才预取（preloadVisibleLinks 默认关闭），
					慢网或"直接点下去"时仍要等。这里在**首屏完全加载后、浏览器空闲时**，
					以低优先级把站内链接逐批预取好，用户点任何一篇都是命中缓存、瞬间打开。

					为什么不会抢首屏流量（这是唯一硬约束）：
					  1) 必须等 document.readyState === 'complete'（load 已过，关键资源全部就绪）；
					  2) 再交给 requestIdleCallback，浏览器明确"这会儿闲着"才动手（带 timeout 兜底）；
					  3) 走 Swup 低优先级队列（priority: false）—— hover/点击触发的高优先级预取
					     会插到它前面，用户主动操作永远优先；
					  4) 连接判断：saveData / 2g / 3g 一律不预取（4g/wifi 才做）；
					  5) 分批渐进：每批 BATCH 个，用带 deadline 的空闲回调逐批推进，
					     deadline 用完就停下让出主线程，下一轮空闲再继续；
					  6) 总上限 MAX_TOTAL，避免把整站都拉进内存。

					额外收益：预取走的是 Swup 自己的 preload()，因此每个被预取的页面都会触发
					page:preload 钩子，其所需样式表顺带被 ensureCssFromHtml 预热。
					Swup 的 preload() 自带 shouldPreload 保护：跳过 saveData/2g、跨域、
					data-no-swup、当前页自身、以及已在缓存或正在预取的 URL（自动去重）。
				*/
				var PREFETCH_BATCH = 6; // 每批预取多少个
				var MAX_TOTAL = 24; // 每次进入页面最多预取多少个（含后续批次）

				var prefetchedTotal = 0;
				var prefetchStop = false;

				function networkAllowsPrefetch() {
					var c = navigator.connection;
					if (!c) return true;
					if (c.saveData) return false;
					var t = c.effectiveType;
					return !(t === "slow-2g" || t === "2g" || t === "3g");
				}

				// 收集本页值得预取的站内链接（导航/侧栏/文内，统一按下述条件筛选）
				// 按"去掉 hash 后的绝对地址"去重：/posts/x/ 与 /posts/x/#s 视为同一目标，
				// 避免对同一页面发起两次预取。
				function collectPrefetchTargets() {
					var s = window.swup;
					if (!s || typeof s.preload !== "function") return [];
					var out = [];
					var seen = {};
					var anchors = document.querySelectorAll("a[href]");
					for (var i = 0; i < anchors.length; i++) {
						var a = anchors[i];
						if (a.target === "_blank") continue;
						if (a.closest("[data-no-swup]")) continue;
						var raw = a.getAttribute("href") || "";
						// 纯锚点不是新页面
						if (!raw || raw.charAt(0) === "#") continue;
						// 只预取同源链接（跨域由 Swup 的 shouldPreload 再兜一次底）
						if (a.origin && a.origin !== window.location.origin) continue;
						var key;
						try {
							var u = new URL(raw, location.href);
							if (u.origin !== window.location.origin) continue;
							u.hash = "";
							key = u.href;
						} catch (e) {
							continue; // 无法解析的 href（如 mailto:、javascript:）跳过
						}
						if (seen[key]) continue;
						seen[key] = true;
						out.push(a);
					}
					return out;
				}

				// 空闲回调的 deadline 支持：老浏览器没有 deadline，退化用定时器
				function onIdle(fn, timeout) {
					if (window.requestIdleCallback) {
						window.requestIdleCallback(fn, { timeout: timeout });
					} else {
						window.setTimeout(fn, 200);
					}
				}

				// 逐批推进：把"还没预取的链接"每批取 BATCH 个，直到达到上限
				function prefetchBatch() {
					if (prefetchStop) return;
					if (!networkAllowsPrefetch()) return;
					var s = window.swup;
					if (!s || typeof s.preload !== "function") return;

					var all = collectPrefetchTargets();
					// cache.has / preloadPromises 已由 Swup 去重，这里只负责分批
					var pending = all.slice(prefetchedTotal);
					if (!pending.length) return;

					var batch = pending.slice(0, PREFETCH_BATCH);
					for (var i = 0; i < batch.length; i++) {
						try {
							// priority: false => 低优先级，用户主动触发的预取优先
							s.preload(batch[i], { priority: false });
						} catch (e) {
							/* 单个失败不影响其他 */
						}
					}
					prefetchedTotal += batch.length;

					if (prefetchedTotal < MAX_TOTAL && prefetchedTotal < all.length) {
						// 还有剩余，下一轮空闲继续（不阻塞主线程）
						onIdle(function () {
							prefetchBatch();
						}, 3000);
					}
				}

				function scheduleIdlePrefetch() {
					if (document.readyState !== "complete") {
						window.addEventListener("load", scheduleIdlePrefetch, { once: true });
						return;
					}
					onIdle(function () {
						prefetchBatch();
					}, 4000);
				}

				var hooksBound = false;
				function setup() {
					var s = window.swup;
					if (hooksBound || !s || !s.hooks) return;
					hooksBound = true;
					s.hooks.on("page:view", onPageView);
					// page:preload 由 SwupPreloadPlugin 创建（cache: true 时才存在）
					if (!s.hooks.exists || s.hooks.exists("page:preload")) {
						s.hooks.on("page:preload", onPagePreload);
					}
					// 每次切页后（新页面 = 新链接）重置计数并重新在空闲时预取
					s.hooks.on("page:view", function () {
						prefetchedTotal = 0;
						prefetchStop = false;
						scheduleIdlePrefetch();
					});
				}

				// Swup 4 不派发 swup:enable 这个 DOM 事件，而本脚本（defer）又先于 Swup 的初始化模块执行：
				// 只监听事件时钩子永远注册不上，切进公式文章就不会补注入 KaTeX 样式。
				// 与 Layout.astro 的做法一致：事件 + 轮询双保险，setup 自身幂等。
				function setupWhenReady() {
					if (window.swup && window.swup.hooks) return setup();
					var timer = setInterval(function () {
						if (!window.swup || !window.swup.hooks) return;
						clearInterval(timer);
						setup();
					}, 50);
					document.addEventListener("swup:enable", function () {
						clearInterval(timer);
						setup();
					});
				}
				setupWhenReady();

				onPageView();
				scheduleIdlePrefetch();
			})();
