/**
 * Twikoo 评论质量门禁 —— 前端拦截器
 * ---------------------------------------------------------------
 * 原理：Twikoo 的 envId 是绝对 URL，所以它用原生 XMLHttpRequest 发请求。
 * 我们 patch XHR 的 open/send，嗅探 COMMENT_SUBMIT，先调 /api/comment-guard 拿质量判定，
 * 再按判定决定「直接放行 / 弹窗确认 / 拦截」，最后用 fetch 重放或伪造响应喂回 Twikoo。
 *
 * 统一登录用户跳过前端门禁（不调判定端点、不弹确认框）：质量数值由服务端在提交时
 * 经 Jev 判定落库，拦不拦也由服务端按会话独立决定 —— 这里的登录态只决定门禁
 * 跑不跑，不构成安全边界。
 *
 * 任何一步失败都 fail-open —— 评论必须能正常发出去。
 *
 * 全局只安装一次（Swup 换页会重建 Vue 实例，但 XHR patch 挂在原型上，天然存活）。
 */
(function () {
	"use strict";

	if (window.__tkGuardInstalled) return;
	window.__tkGuardInstalled = true;

	var cfg = window.__tkQualityGuard || {};
	if (cfg.enabled === false) return;

	var PROXY_PATH = cfg.path || "/api/twikoo";
	var GUARD_PATH = cfg.guardPath || "/api/comment-guard";
	var JUDGE_TIMEOUT_MS = 10000;
	var CONFIRM_TIMEOUT_MS = 90000;

	/** 最近一次需要去前缀自定义文案（供 MutationObserver 用） */
	var pendingMessage = null;

	// ===================== CSS =====================

	function injectStyle() {
		var css = [
			// 评论质量数值：纯文本，颜色继承同一行 .tk-meta 的实测颜色；无 opacity，悬停不变
			".tk-quality-score{margin-left:.4em;font-size:.85em;font-variant-numeric:tabular-nums;color:inherit;}",
			// 遮罩：与 Issues 弹窗同色（--scrim），不模糊
			".tk-qg-mask{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;",
			"background:var(--scrim);animation:tkqg-fade .15s ease-out;}",
			"@keyframes tkqg-fade{from{opacity:0}to{opacity:1}}",
			"@media (prefers-reduced-motion: reduce){.tk-qg-mask{animation:none}}",
			// 面板：纸面、1px 线、直角、无阴影（与 Issues 弹窗一致）
			".tk-qg-dialog{width:min(92vw,26rem);padding:24px;border-radius:0;",
			"background:var(--paper);color:var(--ink);box-shadow:none;border:1px solid var(--line);}",
			".tk-qg-title{font:400 20px/1.4 var(--font-read);margin:0 0 4px;color:var(--ink);}",
			".tk-qg-text{font-size:12px;line-height:1.8;color:var(--ink);white-space:pre-wrap;}",
			".tk-qg-meta{margin-top:12px;font-size:12px;line-height:1.8;color:var(--muted);}",
			".tk-qg-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;margin-top:20px;}",
			// 按钮：纯文字；「仍然发布」加 1px 底线（同 Issues「提交 Issue」）
			".tk-qg-btn{cursor:pointer;height:44px;padding:0 2px;border:0;border-radius:0;background:none;",
			"font-size:12px;font-weight:400;color:var(--muted);transition:color .2s,border-color .2s;}",
			".tk-qg-btn:hover{color:var(--ink);}",
			".tk-qg-btn.tk-qg-ok{height:40px;color:var(--ink);border-bottom:1px solid var(--control-line);}",
			".tk-qg-btn.tk-qg-ok:hover{border-bottom-color:var(--accent);color:var(--accent);}",
			".tk-qg-btn:focus-visible{outline:2px solid var(--accent);outline-offset:3px;}",
		].join("");
		var style = document.createElement("style");
		style.id = "tk-quality-guard-style";
		style.textContent = css;
		document.head.appendChild(style);
	}

	// ===================== 质量数值（渲染到 meta 行） =====================

	/**
	 * 服务端把质量分放在评论正文末尾的隐藏载体 <span class="tk-q-data" data-q="0.88" hidden>，
	 * 这里读出来，在评论的 meta 行（位置 / 系统 / 来源之后）渲染成可见数值。
	 *
	 * 数值语义：0~1，越大越高质量。
	 * 如果将来换成会反向的原语（例如"越大越差"的 Score），在服务端折算时取 1-x 即可，前端不用改。
	 */
	function injectQualityTags(root) {
		var scope = root || document;
		var comments = scope.querySelectorAll(".tk-comment");
		for (var i = 0; i < comments.length; i++) {
			var el = comments[i];
			if (el.querySelector(".tk-quality-score")) continue;
			var data = el.querySelector(".tk-q-data[data-q]");
			if (!data) continue;
			var q = Number(data.getAttribute("data-q"));
			if (!isFinite(q)) continue;
			var meta = el.querySelector(".tk-meta");
			if (!meta) continue;

			var tag = document.createElement("span");
			tag.className = "tk-quality-score";
			tag.textContent = q.toFixed(2);
			tag.setAttribute("title", "评论质量 " + q.toFixed(2) + "（0~1，越高越优质 · Jev 判定）");
			meta.appendChild(tag);
		}
	}

	// ===================== 工具 =====================

	function stripTags(html) {
		var d = document.createElement("div");
		d.innerHTML = String(html || "");
		return (d.textContent || "").trim();
	}

	function withTimeout(promise, ms) {
		return new Promise(function (resolve, reject) {
			var timer = setTimeout(function () {
				reject(new Error("timeout"));
			}, ms);
			promise.then(
				function (v) {
					clearTimeout(timer);
					resolve(v);
				},
				function (e) {
					clearTimeout(timer);
					reject(e);
				},
			);
		});
	}

	/** 把结果喂回被拦下的 XHR（Twikoo 只读 readyState/status/responseText，用实例级阴影即可） */
	function finalize(xhr, status, text) {
		try {
			Object.defineProperty(xhr, "readyState", { get: () => 4, configurable: true });
			Object.defineProperty(xhr, "status", { get: () => status, configurable: true });
			Object.defineProperty(xhr, "responseText", { get: () => text, configurable: true });
			Object.defineProperty(xhr, "response", { get: () => text, configurable: true });
		} catch (err) {
			/* 极端情况下退回直接写属性 */
			try {
				xhr.readyState = 4;
				xhr.status = status;
				xhr.responseText = text;
			} catch (_) {}
		}
		var handler = xhr.onreadystatechange;
		if (typeof handler === "function") {
			try {
				handler.call(xhr, { type: "readystatechange" });
			} catch (err) {
				console.warn("[tk-quality-guard] 回调异常", err);
			}
		}
		if (typeof xhr.onload === "function" && status === 200) {
			try {
				xhr.onload.call(xhr, { type: "load" });
			} catch (_) {}
		}
	}

	/** 重放被拦下的提交；token 为 null 时服务端会兜底复判 */
	function replay(xhr, rawBody, token) {
		var headers = { "Content-Type": "application/json" };
		if (token) headers["X-Quality-Token"] = token;

		// 重放必须用安装拦截器之前保存的原生 fetch：window.fetch 已被下方拦截器替换，
		// 走全局 fetch 会被自己再次拦下，陷入「判定 → 重放 → 再判定」的循环，评论永远发不出去。
		return withTimeout(
			nativeFetch.call(window, PROXY_PATH, { method: "POST", headers: headers, body: rawBody }),
			JUDGE_TIMEOUT_MS + 5000,
		)
			.then(function (resp) {
				return resp.text().then(function (text) {
					if (resp.status !== 200) {
						var msg = "提交失败，请稍后重试";
						try {
							msg = JSON.parse(text).message || msg;
						} catch (_) {}
						setPendingMessage(msg);
						return finalize(xhr, 200, JSON.stringify({ message: msg }));
					}
					finalize(xhr, 200, text);
				});
			})
			.catch(function () {
				setPendingMessage("网络异常，请稍后重试");
				finalize(xhr, 200, JSON.stringify({ message: pendingMessage }));
			});
	}

	// ===================== 确认弹窗 =====================

	function showConfirm(verdict) {
		return new Promise(function (resolve) {
			var mask = document.createElement("div");
			mask.className = "tk-qg-mask";

			var dialog = document.createElement("div");
			dialog.className = "tk-qg-dialog";

			var title = document.createElement("div");
			title.className = "tk-qg-title";
			title.textContent = verdict.action === "confirm" && verdict.label === "spam" ? "发布前确认" : "发布前确认";

			var text = document.createElement("div");
			text.className = "tk-qg-text";
			text.textContent = verdict.message || "这条评论可能不符合本站的评论规范，仍要发布吗？";

			var meta = document.createElement("div");
			meta.className = "tk-qg-meta";

			var actions = document.createElement("div");
			actions.className = "tk-qg-actions";

			var cancel = document.createElement("button");
			cancel.type = "button";
			cancel.className = "tk-qg-btn";
			cancel.textContent = "我再改改";

			var confirm = document.createElement("button");
			confirm.type = "button";
			confirm.className = "tk-qg-btn tk-qg-ok";
			confirm.textContent = "仍然发布";

			actions.appendChild(cancel);
			actions.appendChild(confirm);
			dialog.appendChild(title);
			dialog.appendChild(text);
			dialog.appendChild(meta);
			dialog.appendChild(actions);
			mask.appendChild(dialog);
			document.body.appendChild(mask);

			var remaining = Math.round(CONFIRM_TIMEOUT_MS / 1000);
			var done = false;

			function tick() {
				meta.textContent = remaining + " 秒后自动取消";
				if (remaining <= 0) {
					finish(false);
					return;
				}
				remaining -= 1;
			}

			var timer = setInterval(tick, 1000);
			tick();

			function finish(ok) {
				if (done) return;
				done = true;
				clearInterval(timer);
				document.removeEventListener("keydown", onKey, true);
				if (mask.parentNode) mask.parentNode.removeChild(mask);
				resolve(ok);
			}

			function onKey(e) {
				if (e.key === "Escape") {
					e.preventDefault();
					finish(false);
				}
			}

			cancel.addEventListener("click", function () {
				finish(false);
			});
			confirm.addEventListener("click", function () {
				finish(true);
			});
			mask.addEventListener("click", function (e) {
				if (e.target === mask) finish(false);
			});
			document.addEventListener("keydown", onKey, true);
			confirm.focus();
		});
	}

	// ===================== 统一登录态 =====================

	// 复用侧栏账户面板挂的 __getIdentity（未挂载时自己拉一次），结果缓存到本页会话。
	// 只决定「前端门禁跑不跑」：结果可被控制台篡改，不构成安全边界 ——
	// 拦不拦由服务端 /api/twikoo 直查 AUTH_DB 会话独立判定。
	var loggedIn = null;

	function resolveLoggedIn() {
		if (loggedIn !== null) return Promise.resolve(loggedIn);
		var get = null;
		try { get = window.__getIdentity; } catch (_) {}
		var p;
		try {
			p = typeof get === "function"
				? get()
				: fetch("/api/comment-identity", { headers: { "cache-control": "no-cache" } })
					.then(function (r) { return r.json(); });
		} catch (_) {
			p = Promise.resolve(null);
		}
		return Promise.resolve(p)
			.then(function (identity) {
				loggedIn = !!(identity && identity.loggedIn);
				return loggedIn;
			})
			.catch(function () {
				loggedIn = false;
				return false;
			});
	}

	// ===================== 主流程 =====================

	function runGuard(xhr, rawBody, payload) {
		var text = stripTags(payload.comment || "");
		if (!text) return replay(xhr, rawBody, null);

		resolveLoggedIn().then(function (isLoggedIn) {
			// 统一登录用户跳过前端门禁：无 token 重放，质量数值与拦不拦由服务端在提交时判定
			if (isLoggedIn) return replay(xhr, rawBody, null);

			return withTimeout(
				fetch(GUARD_PATH, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ text: payload.comment || "", url: payload.url || location.pathname }),
				}).then(function (r) {
					return r.json();
				}),
				JUDGE_TIMEOUT_MS,
			)
				.then(function (verdict) {
					if (!verdict || verdict.action === "pass") {
						return replay(xhr, rawBody, verdict && verdict.token);
					}

					if (verdict.action === "block") {
						var msg = verdict.message || "疑似商业广告或垃圾内容，已拦截。";
						setPendingMessage(msg);
						return finalize(xhr, 200, JSON.stringify({ message: msg }));
					}

					// confirm：弹窗确认
					return showConfirm(verdict).then(function (ok) {
						if (!ok) {
							var cancelMsg = "已取消发送，内容已为你保留。";
							setPendingMessage(cancelMsg);
							return finalize(xhr, 200, JSON.stringify({ message: cancelMsg }));
						}
						return replay(xhr, rawBody, verdict.token);
					});
				})
				.catch(function () {
					// fail-open：判定不可用就直接放行
					return replay(xhr, rawBody, null);
				});
		}).catch(function () {
			// 外层兜底：登录态解析异常也直接放行，绝不让提交悬死
			return replay(xhr, rawBody, null);
		});
	}

	/** 弱化 Twikoo 自带的「评论失败: 」前缀（我们主动产生的提示不该看着像故障） */
	// 注意：不要常驻监听 body 子树 —— Swup 切页面时 DOM 大量变动会疯狂触发回调。
	// 改成「需要显示自定义提示时才临时观察，显示完立刻断开」。
	var errorObserver = null;

	function stopErrorWatch() {
		if (errorObserver) {
			errorObserver.disconnect();
			errorObserver = null;
		}
		pendingMessage = null;
	}

	function ensureErrorWatch() {
		if (errorObserver || !pendingMessage) return;
		errorObserver = new MutationObserver(function () {
			if (!pendingMessage) {
				stopErrorWatch();
				return;
			}
			var nodes = document.querySelectorAll(".tk-error-message");
			for (var i = 0; i < nodes.length; i++) {
				var node = nodes[i];
				var current = (node.textContent || "").trim();
				if (current.indexOf(pendingMessage) === -1) continue;
				if (current === pendingMessage) {
					stopErrorWatch();
					return;
				}
				node.textContent = pendingMessage;
				node.setAttribute("data-tk-qg", "1");
				stopErrorWatch();
				return;
			}
		});
		errorObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
	}

	/** 记录自定义提示文案，并把观察器打开（只在此期间开着） */
	function setPendingMessage(msg) {
		pendingMessage = msg;
		ensureErrorWatch();
	}

	// ===================== XHR patch =====================

	var nativeOpen = XMLHttpRequest.prototype.open;
	var nativeSend = XMLHttpRequest.prototype.send;

	XMLHttpRequest.prototype.open = function (method, url) {
		try {
			var resolved = new URL(url, location.origin);
			if (resolved.pathname === PROXY_PATH) this.__tkProxyUrl = resolved.href;
		} catch (_) {}
		return nativeOpen.apply(this, arguments);
	};

	XMLHttpRequest.prototype.send = function (body) {
		if (!this.__tkProxyUrl || typeof body !== "string") {
			return nativeSend.apply(this, arguments);
		}
		var payload = null;
		try {
			payload = JSON.parse(body);
		} catch (_) {}
		if (!payload || payload.event !== "COMMENT_SUBMIT") {
			return nativeSend.apply(this, arguments);
		}
		// 拦下：不调用原生 send
		runGuard(this, body, payload);
	};

	// 将来 Twikoo 若改用 fetch，这里同样能拦住
	var nativeFetch = window.fetch;
	if (typeof nativeFetch === "function") {
		window.fetch = function (input, init) {
			try {
				var url = typeof input === "string" ? input : input && input.url;
				var resolved = new URL(url, location.origin);
				var body = init && init.body;
				if (resolved.pathname === PROXY_PATH && typeof body === "string") {
					var parsed = JSON.parse(body);
					if (parsed && parsed.event === "COMMENT_SUBMIT") {
						return new Promise(function (resolve) {
							var fake = {
								readyState: 0,
								status: 0,
								responseText: "",
								onreadystatechange: null,
								__resolve: resolve,
							};
							var original = fake.onreadystatechange;
							fake.onreadystatechange = original;
							runGuard(fake, body, parsed);
							// runGuard 内部会调用 finalize → 触发我们的回调；这里兜底解析
							setTimeout(function () {
								if (fake.__settled) return;
								fake.__settled = true;
								resolve(
									new Response(fake.responseText || "{}", {
										status: fake.status || 200,
										headers: { "Content-Type": "application/json" },
									}),
								);
							}, JUDGE_TIMEOUT_MS + CONFIRM_TIMEOUT_MS + 2000);
						});
					}
				}
			} catch (_) {}
			return nativeFetch.apply(this, arguments);
		};
	}

	// ===================== 质量排序 =====================

	window.__tkApplyQualitySort = function () {
		try {
			// ⚠️ Twikoo 初始化后会把 #tcomment 整个移除并换成 #twikoo，所以这里用 .tk-comments 定位
			var el = document.querySelector("#twikoo .tk-comments") || document.querySelector(".tk-comments");
			if (!el) return;

			injectQualityTags(el);

			var vm = el.__vue__ || (el.__vueParentComponent && el.__vueParentComponent.proxy);
			var list = vm && vm.comments;
			if (!Array.isArray(list) || list.length === 0) return;
			var sorted = list.slice().sort(function (a, b) {
				var qa = typeof a._q === "number" ? a._q : -1;
				var qb = typeof b._q === "number" ? b._q : -1;
				if (qb !== qa) return qb - qa;
				return (Number(b.created) || 0) - (Number(a.created) || 0);
			});
			list.splice.apply(list, [0, list.length].concat(sorted));
		} catch (err) {
			// 排序/注入失败不影响任何功能（服务端已按质量序返回）
		}
	};

	// ===================== 启动 =====================

	function boot() {
		injectStyle();

	}

	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", boot, { once: true });
	} else {
		boot();
	}
})();
