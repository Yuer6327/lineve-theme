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
	// 只拦截发往「当前源 + 配置路径」的同域代理请求：本地开发时 Twikoo 可能直连外部后端，
	// 即使外部地址的路径恰好等于 PROXY_PATH 也不能拦（否则提交会被重放到本地代理路径）。
	var PROXY_URL = (function () {
		try {
			return new URL(PROXY_PATH, location.origin).href;
		} catch (_) {
			return PROXY_PATH;
		}
	})();
	// 只按「源 + 路径」比对：页面实例令牌等查询参数可以随同域代理 URL 一起进来。
	var PROXY_ORIGIN = location.origin;
	var PROXY_PATHNAME = PROXY_PATH;
	try {
		var proxyParsed = new URL(PROXY_URL, location.origin);
		PROXY_ORIGIN = proxyParsed.origin;
		PROXY_PATHNAME = proxyParsed.pathname;
	} catch (_) {}
	var JUDGE_TIMEOUT_MS = 10000;
	var CONFIRM_TIMEOUT_MS = 90000;
	var REPLAY_NOTICE_MS =
		Number(cfg.replayNoticeMs) > 0 ? Number(cfg.replayNoticeMs) : 30000;
	var NOTICE_MS = 6000;
	var PENDING_REPLAY_TEXT =
		"提交结果尚未确认，请稍后回原文章核对，勿重复提交。";
	var SUCCESS_OUTCOME = "已发布成功。";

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
			// 换页提示：没有遮罩，不阻断操作，自动消失
			".tk-qg-notice{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9998;",
			"max-width:min(92vw,26rem);padding:12px 16px;border:1px solid var(--line);border-radius:0;",
			"background:var(--paper);color:var(--ink);font-size:12px;line-height:1.8;white-space:pre-line;}",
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
			tag.setAttribute(
				"title",
				"评论质量 " + q.toFixed(2) + "（0~1，越高越优质 · Jev 判定）",
			);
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
			Object.defineProperty(xhr, "readyState", {
				get: () => 4,
				configurable: true,
			});
			Object.defineProperty(xhr, "status", {
				get: () => status,
				configurable: true,
			});
			Object.defineProperty(xhr, "responseText", {
				get: () => text,
				configurable: true,
			});
			Object.defineProperty(xhr, "response", {
				get: () => text,
				configurable: true,
			});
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

	// ===================== 页面实例绑定 =====================
	// 判定与确认都是异步的（判定最长 10s，确认最长 90s），期间访客可能已经经 Swup 切到
	// 别的页面。提交必须绑定到发起它的页面实例：原页面内容被替换、实例令牌失效后，
	// 不再弹出确认框、也不再重放旧文章的提交（导航即取消尚未完成的提交）。
	// 实例令牌由 Layout 在每次 twikoo.init 时写进 envId 的 tk-page 查询参数，并经
	// window.__tkCommentPage 记录当前实例。
	//
	// 提交实例绑定：Twikoo 1.7 在点击发送后先做验证码等异步准备，结束后才发 COMMENT_SUBMIT，
	// 期间 SDK 通过共享的 Vue 原型读取全局最新的 envId 与 path —— 换页后旧实例的迟到提交
	// 会带上新实例的令牌与路径，无法从请求本身判断它来自哪个页面。所以在访客点击「发送」或
	// 按 Ctrl+Enter 的那一刻（异步准备开始之前）就把这一实例固定下来：
	//   1) 给评论框组件挂一份 path 固定的自有 $twikoo 快照（迟到提交的 body.url 仍是原文章）；
	//   2) 给组件挂一个 $tcb 垫片，提交改走实例自己的 envId（带点击那一刻的 tk-page 令牌与
	//      tk-box 评论框标识）。
	// 这样请求 URL 里的 tk-page 令牌就是「点击时页面实例」的稳定标识：换页后当前实例令牌
	// 已变（或已清空），旧请求据此被取消；同一文章重新进入后的新提交带新令牌，互不干扰。
	// tk-box 则区分同一页面里的主评论框与各个回复框，回执各自找回发起提交的那个评论框。
	var EVENT_NAME_RE = /^[A-Z_]{1,40}$/;

	function submitBoxOf(node) {
		if (!node) return null;
		var el =
			typeof node.closest === "function" ? node : node.parentElement || null;
		if (!el || typeof el.closest !== "function") return null;
		return el.closest(".tk-submit");
	}

	function proxyHrefForToken(token, boxId) {
		try {
			var u = new URL(PROXY_URL, location.origin);
			u.searchParams.set("tk-page", token);
			if (boxId) u.searchParams.set("tk-box", boxId);
			return u.href;
		} catch (_) {
			return PROXY_URL;
		}
	}

	/** 以固定 envId 发起与原 SDK URL 模式相同的 XHR 请求（body 字段顺序、accessToken 读写保持一致） */
	function pinnedCallFunction(envHref, options) {
		var data = (options && options.data) || {};
		var event = data.event;
		if (typeof event !== "string" || !EVENT_NAME_RE.test(event)) {
			// 原 SDK 在 URL 模式下非 200 后会按小写事件名重试并因 $tcb 为空抛错，这里同样拒绝
			return Promise.reject(new TypeError("tk-guard: unsupported event"));
		}
		return new Promise(function (resolve, reject) {
			try {
				var accessToken = null;
				try {
					accessToken = localStorage.getItem("twikoo-access-token");
				} catch (_) {}
				var body = { event: event, accessToken: accessToken };
				for (var key in data) {
					if (Object.prototype.hasOwnProperty.call(data, key))
						body[key] = data[key];
				}
				body.envId = envHref;
				var xhr = new XMLHttpRequest();
				xhr.onreadystatechange = function () {
					if (xhr.readyState !== 4) return;
					if (xhr.status !== 200) {
						reject(xhr.status);
						return;
					}
					try {
						var parsed = JSON.parse(xhr.responseText);
						// COMMENT_SUBMIT 回执里的令牌由 replay 在当前会话校验后才采纳；
						// 这里不能再写 localStorage，否则会绕过校验覆盖登录凭据
						if (event !== "COMMENT_SUBMIT") {
							try {
								if (parsed && parsed.accessToken)
									localStorage.setItem("twikoo-access-token", parsed.accessToken);
							} catch (_) {}
						}
						resolve({ result: parsed });
					} catch (err) {
						reject(err);
					}
				};
				xhr.open("POST", envHref);
				xhr.setRequestHeader("Content-Type", "application/json");
				xhr.send(JSON.stringify(body));
			} catch (err) {
				reject(err);
			}
		});
	}

	// 每个评论框节点一个稳定标识：同一页面的主评论框与回复框共用页面令牌，但节点各不相同；
	// 提交请求的 envId 带上 tk-box=<节点标识>，回执据此找回发起这次提交的那个评论框。
	// 提交结果只在原评论框仍挂在文档里时交给它：同页打开回复框提交后，访客可能在等待判定时
	// 把回复框关掉 → 节点脱离文档，不能再把确认回调交给已移除的组件；换页后实例令牌已变，
	// 走 cancelStale。boundBoxes 按节点标识存储 { box, token }；框关闭后只保留 closed 标记，
	// 不再攥着已脱离文档的节点。
	var boundBoxes = Object.create(null);
	var boxIdSeq = 0;

	/** 释放已关闭评论框的节点引用（保留 closed 标记：后续迟到请求仍会被判为无接收方），
	 *  并删除旧页面实例（token 不同）的记录。 */
	function pruneBoundBoxes(token) {
		for (var id in boundBoxes) {
			var entry = boundBoxes[id];
			if (!entry) continue;
			if (!token || entry.token !== token) {
				delete boundBoxes[id];
			} else if (entry.box && entry.box.isConnected === false) {
				boundBoxes[id] = { box: null, token: entry.token, closed: true };
			}
		}
	}

	function releaseClosedBox(page) {
		if (!page || !page.boxId) return;
		if (!Object.prototype.hasOwnProperty.call(boundBoxes, page.boxId)) return;
		var entry = boundBoxes[page.boxId];
		if (
			entry &&
			entry.token === page.token &&
			entry.box &&
			entry.box.isConnected === false
		) {
			boundBoxes[page.boxId] = {
				box: null,
				token: entry.token,
				closed: true,
			};
		}
	}

	/** 图片上传（parseAndUploadPhoto）保持 SDK 的 URL 模式：用派生的 this 执行原方法，
	 *  让上传分支看到 $tcb 为 null（与未接入垫片时一致，避免 IMAGE_CDN=qcloud 时改走云客户端上传），
	 *  同时不触碰组件自身的 isSending / $tcb 状态 —— 发送期间并发的 COMMENT_SUBMIT 仍能拿到固定传输。 */
	function guardUploadTransport(vm) {
		try {
			if (
				typeof vm.parseAndUploadPhoto !== "function" ||
				vm.__tkGuardUploadWrapped
			)
				return;
			vm.__tkGuardUploadWrapped = true;
			// Vue 2 会把 methods 绑定到 vm 上；未绑定的原函数在 $options.methods 里
			var raw =
				(vm.$options &&
					vm.$options.methods &&
					typeof vm.$options.methods.parseAndUploadPhoto === "function" &&
					vm.$options.methods.parseAndUploadPhoto) ||
				vm.parseAndUploadPhoto;
			vm.parseAndUploadPhoto = function () {
				var uploadThis = Object.create(vm);
				Object.defineProperty(uploadThis, "$tcb", {
					value: null,
					writable: true,
					configurable: true,
					enumerable: false,
				});
				// 与 URL 模式 getUserId() 一致：$tcb 为 null 时读本地 access-token
				uploadThis.getUserId = function () {
					try {
						return localStorage.getItem("twikoo-access-token");
					} catch (_) {
						return null;
					}
				};
				return raw.apply(uploadThis, arguments);
			};
		} catch (_) {}
	}

	function boxIdFor(box) {
		var id = null;
		try {
			id = box.__tkGuardBoxId || null;
		} catch (_) {}
		if (id) return id;
		boxIdSeq += 1;
		id = "tkb-" + boxIdSeq + "-" + Math.random().toString(36).slice(2, 8);
		try {
			Object.defineProperty(box, "__tkGuardBoxId", {
				value: id,
				configurable: true,
				enumerable: false,
			});
		} catch (_) {
			try {
				box.__tkGuardBoxId = id;
			} catch (_) {}
		}
		return id;
	}

	/** 在提交动作开始前固定评论框实例。返回点击那一刻实例的路径（拿不到组件实例时退回当前路径）。 */
	function bindSubmitInstance(box) {
		var vm = null;
		try {
			vm = box && box.__vue__;
		} catch (_) {}
		if (!vm) return location.pathname;
		var path = location.pathname;
		try {
			if (vm.$twikoo && typeof vm.$twikoo === "object") {
				if (!Object.prototype.hasOwnProperty.call(vm, "$twikoo")) {
					path =
						typeof vm.$twikoo.path === "string" && vm.$twikoo.path
							? vm.$twikoo.path
							: location.pathname;
					var snap = Object.create(vm.$twikoo);
					snap.path = path;
					vm.$twikoo = snap;
				} else {
					path = vm.$twikoo.path || location.pathname;
				}
			}
		} catch (_) {}
		try {
			var token = window.__tkCommentPage || "";
			if (!token) return path;
			// 先释放同页已关闭回复框的节点引用、清掉旧页面实例的记录
			pruneBoundBoxes(token);
			var boxId = boxIdFor(box);
			boundBoxes[boxId] = { box: box, token: token };
			// 新的发送动作开始：清掉上次超时留在该组件上的待确认标记，旧提交的迟到回执不再改动它
			try {
				vm.__tkGuardPendingSub = null;
			} catch (_) {}
			// $tcb 只在评论提交（isSending）中生效：原 SDK 在 URL 模式下 $tcb 为 null。
			// 传输按调用操作选择：只有 COMMENT_SUBMIT 走固定传输（带 tk-page / tk-box），
			// 其他事件（如图片上传 UPLOAD_IMAGE）仍按 SDK 的 URL 模式发往代理。
			if (!Object.prototype.hasOwnProperty.call(vm, "$tcb")) {
				var envHref = proxyHrefForToken(token, boxId);
				var shim = {
					app: {
						callFunction: function (options) {
							var data = (options && options.data) || {};
							if (data.event === "COMMENT_SUBMIT")
								return pinnedCallFunction(envHref, options);
							return pinnedCallFunction(PROXY_URL, options);
						},
					},
					// 组件 getUserId() 读 $tcb.auth.currentUser.uid（仅发送过程可能走到），给只读占位
					auth: { currentUser: { uid: token } },
				};
				Object.defineProperty(vm, "$tcb", {
					configurable: true,
					enumerable: false,
					get: function () {
						return vm.isSending ? shim : null;
					},
					set: function (value) {
						Object.defineProperty(vm, "$tcb", {
							value: value,
							writable: true,
							configurable: true,
							enumerable: false,
						});
					},
				});
			}
			guardUploadTransport(vm);
		} catch (_) {}
		return path;
	}

	function onGuardClick(e) {
		var target = e && e.target;
		if (!target || typeof target.closest !== "function") return;
		// 评论区里的点击可能关掉某个回复框：等这轮事件处理（DOM 更新）结束后再释放已关闭框的引用
		try {
			if (target.closest(".tk-comments")) {
				setTimeout(function () {
					pruneBoundBoxes(window.__tkCommentPage || "");
				}, 0);
			}
		} catch (_) {}
		var btn = target.closest(".tk-send");
		if (!btn || btn.disabled) return;
		bindSubmitInstance(submitBoxOf(btn));
	}

	function onGuardKeyUp(e) {
		if (!e || !(e.ctrlKey || e.metaKey)) return;
		if (e.key !== "Enter" && e.keyCode !== 13) return;
		var target = e.target;
		if (
			!target ||
			target.tagName !== "TEXTAREA" ||
			typeof target.closest !== "function"
		)
			return;
		if (typeof target.value === "string" && !target.value.trim()) return;
		if (!target.closest(".tk-submit")) return;
		var box = submitBoxOf(target);
		var vm = null;
		try {
			vm = box && box.__vue__;
		} catch (_) {}
		// 与 SDK 的 onEnterKeyUp 保持同样条件：canSend 为假或正在发送时 SDK 不会发出新提交，
		// 这里也不能当成新的发送动作（否则会清掉上一条提交的待确认标记）
		if (vm && (vm.isSending === true || vm.canSend === false)) return;
		bindSubmitInstance(box);
	}

	function capturePage(payload, xhr) {
		// 以提交载荷里的文章路径为准（来源是发起提交的 Twikoo 实例，点击时已固定 path）；
		// 载荷缺失时才退回当前路径。
		var path = location.pathname;
		if (payload && typeof payload.url === "string" && payload.url) {
			try {
				path = new URL(payload.url, location.origin).pathname;
			} catch (_) {}
		}
		// 评论开头片段：跨页/迟到提示用它标明是哪一条提交，多条回执同时出现时访客能分辨
		var excerpt = "";
		try {
			var plain = stripTags(payload && payload.comment ? payload.comment : "");
			excerpt = plain.length > 14 ? plain.slice(0, 14) + "…" : plain;
		} catch (_) {}
		var anchor = null;
		try {
			anchor =
				(document.querySelector && document.querySelector(".post-comments")) ||
				(document.querySelector && document.querySelector("#twikoo")) ||
				(document.getElementById && document.getElementById("tcomment")) ||
				null;
		} catch (_) {}
		// 请求 URL 的 tk-page 令牌与 tk-box 评论框标识：点击时绑定的实例会让它们带点击那一刻的值
		// （见 bindSubmitInstance），没有绑定时退回 SDK 自己填的 envId。
		var token = (xhr && xhr.__tkPageToken) || null;
		var boxId = (xhr && xhr.__tkBoxId) || null;
		if (
			(!token || !boxId) &&
			payload &&
			typeof payload.envId === "string" &&
			payload.envId
		) {
			try {
				var envUrl = new URL(payload.envId, location.origin);
				if (
					envUrl.origin === PROXY_ORIGIN &&
					envUrl.pathname === PROXY_PATHNAME
				) {
					if (!token)
						token =
							(envUrl.searchParams && envUrl.searchParams.get("tk-page")) ||
							null;
					if (!boxId)
						boxId =
							(envUrl.searchParams && envUrl.searchParams.get("tk-box")) ||
							null;
				}
			} catch (_) {}
		}
		var box = null;
		var boxClosed = false;
		if (boxId && Object.prototype.hasOwnProperty.call(boundBoxes, boxId)) {
			var entry = boundBoxes[boxId];
			if (entry && (!token || entry.token === token)) {
				box = entry.box || null;
				boxClosed =
					!!entry.closed || (!!entry.box && entry.box.isConnected === false);
			}
		}
		return {
			path: path,
			excerpt: excerpt,
			anchor: anchor,
			token: token,
			boxId: boxId,
			box: box,
			boxClosed: boxClosed,
			// 提交触发时的本地登录凭据快照：仅凭据全程未变时才采纳回执里的新令牌
			accessToken: readAccessToken(),
		};
	}

	function pageAlive(page) {
		if (!page) return false;
		// 请求带了实例令牌：它就是点击那一刻绑定的页面实例，直接与当前实例比对。
		// 令牌一致说明提交来自当前挂载的评论实例，哪怕地址栏因导航提前变化、内容尚未替换也照常提交。
		if (page.token) return window.__tkCommentPage === page.token;
		if (location.pathname !== page.path) return false;
		if (page.anchor && page.anchor.isConnected === false) return false;
		return true;
	}

	/** 提交结果是否有仍有效的接收方：原评论框还挂在文档里（同页关掉回复框后不再是）。 */
	function receiverAlive(page) {
		if (!page) return true;
		if (page.boxClosed) return false;
		if (page.box && page.box.isConnected === false) {
			releaseClosedBox(page);
			return false;
		}
		return true;
	}

	// ===================== 换页提示 =====================
	// 换页后旧请求的取消/未确认结果不会回到已脱离文档的评论框，改在当前页面底部提示访客。
	// 不同提交的回执各自占一行（同一条提交的后续结论只替换自己那一行），多条回执先后到达时
	// 同时展示、互不覆盖。
	var currentNotice = null;
	var currentNoticeTimer = null;
	var noticeEntries = [];
	var submissionSeq = 0;

	function nextSubmissionKey() {
		submissionSeq += 1;
		return "sub-" + submissionSeq;
	}

	/** 提示节点是否仍挂在 body 上（被外部移除时重新创建，而不是更新一个看不见的旧节点） */
	function noticeAttached() {
		if (!currentNotice) return false;
		try {
			if (typeof document.body.contains === "function")
				return document.body.contains(currentNotice);
		} catch (_) {}
		var kids = document.body.children;
		return !!(
			kids &&
			typeof kids.indexOf === "function" &&
			kids.indexOf(currentNotice) !== -1
		);
	}

	function renderNotice() {
		if (!document.body) return;
		// 每条提交的提示各占一行（同一提交的后续结论只改自己那一行；正文相同也不合并）
		var texts = [];
		for (var i = 0; i < noticeEntries.length; i++) {
			var text = noticeEntries[i].text;
			if (text) texts.push(text);
		}
		if (!texts.length) {
			if (currentNotice && currentNotice.parentNode)
				currentNotice.parentNode.removeChild(currentNotice);
			currentNotice = null;
			return;
		}
		if (!noticeAttached()) {
			var notice = document.createElement("div");
			notice.className = "tk-qg-notice";
			notice.setAttribute("role", "status");
			document.body.appendChild(notice);
			currentNotice = notice;
		}
		currentNotice.textContent = texts.join("\n");
		if (currentNoticeTimer) clearTimeout(currentNoticeTimer);
		currentNoticeTimer = setTimeout(function () {
			currentNoticeTimer = null;
			if (currentNotice && currentNotice.parentNode)
				currentNotice.parentNode.removeChild(currentNotice);
			currentNotice = null;
			noticeEntries = [];
		}, NOTICE_MS);
	}

	function showNotice(text, key) {
		try {
			if (!text) return;
			if (key) {
				var found = false;
				for (var i = 0; i < noticeEntries.length; i++) {
					if (noticeEntries[i].key === key) {
						noticeEntries[i].text = text;
						found = true;
						break;
					}
				}
				if (!found) noticeEntries.push({ key: key, text: text });
			} else {
				noticeEntries.push({ key: null, text: text });
			}
			renderNotice();
		} catch (_) {}
	}

	/** 页面已切换：结束这条过期的提交（不重放），并返回 true。
	 *  不调用 setPendingMessage：旧请求的提示不应在新页面启动错误观察器。 */
	function cancelStale(xhr, page, key) {
		if (pageAlive(page)) return false;
		// 页面已切换：旧页面实例绑定的评论框节点已脱离文档，释放它们的引用
		pruneBoundBoxes(window.__tkCommentPage || "");
		showNotice("已切换页面，" + submissionLabel(page) + "未发送。", key);
		finalize(
			xhr,
			200,
			JSON.stringify({ message: "页面已切换，本次评论未发送。" }),
		);
		return true;
	}

	/** 同一页面但原回复框已被访客关掉（脱离文档）：结果没有接收方，安静结束本次提交，
	 *  不弹确认框、不把成功回调交给已移除的组件（避免误清共享草稿），也不在页面提示。 */
	function cancelClosed(xhr, page) {
		if (receiverAlive(page)) return false;
		finalize(
			xhr,
			200,
			JSON.stringify({ message: "评论框已关闭，本次评论未发送。" }),
		);
		return true;
	}

	/** 请求已发出但原页面或评论框已失效：不回交真实回执（避免旧组件的成功副作用，如清空草稿、
	 *  重新加载旧列表），用一个无 id 的失败终态结束旧 SDK 请求，让它走 catch / finally 收尾。 */
	function finalizeStale(xhr) {
		finalize(
			xhr,
			200,
			JSON.stringify({ message: "提交已结束，结果请以页面提示为准。" }),
		);
	}

	/** 给跨页/迟到提示标明归属：哪篇文章、哪条评论（开头片段）。 */
	function submissionLabel(page) {
		var path = page && typeof page.path === "string" ? page.path : "";
		try {
			path = path ? decodeURIComponent(path) : "原页面";
		} catch (_) {
			path = path || "原页面";
		}
		var excerpt = page && typeof page.excerpt === "string" ? page.excerpt : "";
		return "你在 " + path + " 的评论" + (excerpt ? "「" + excerpt + "」" : "");
	}

	/** 按接口契约归类重放回执（通知、评论框状态、列表刷新共用同一套分类）：
	 *  - 2xx 且带评论 id：明确已发布，结束待确认状态
	 *  - 2xx/4xx 且带 message、无 id：明确业务拒绝（未写入），结束待确认状态
	 *  - 5xx（如 504 网关/上游超时）、无法解析或不符合契约：结果未确定，不能声称未发布 */
	function classifyOutcome(status, text) {
		var body = null;
		try {
			body = JSON.parse(text);
		} catch (_) {}
		var code = typeof status === "number" ? status : 0;
		if (
			code >= 200 &&
			code < 300 &&
			body &&
			(body.id || (body.data && body.data.id))
		) {
			return { kind: "published", message: "", text: SUCCESS_OUTCOME };
		}
		if (
			body &&
			typeof body.message === "string" &&
			body.message &&
			((code >= 200 && code < 300) || (code >= 400 && code < 500))
		) {
			return {
				kind: "rejected",
				message: body.message,
				text: "未发布：" + body.message,
			};
		}
		return { kind: "unknown", message: "", text: "" };
	}

	/** 与 SDK URL 模式一致：响应体带 accessToken 时写入 localStorage，供后续请求携带 */
	function adoptAccessToken(text) {
		try {
			var body = JSON.parse(text);
			if (body && typeof body.accessToken === "string" && body.accessToken) {
				localStorage.setItem("twikoo-access-token", body.accessToken);
			}
		} catch (_) {}
	}

	function readAccessToken() {
		try {
			return localStorage.getItem("twikoo-access-token");
		} catch (_) {
			return null;
		}
	}

	function unconfirmedNotice(page, switched) {
		return (
			(switched ? "已切换页面，" : "") +
			submissionLabel(page) +
			"结果未确认，请回原文章核对。"
		);
	}

	/** 换页后才拿到重放回执：把代理给出的明确结论转述到当前页面，并标明是哪篇文章的哪条评论。
	 *  成功回执可能清空共享草稿、拒绝原因只留在旧评论框里，所以旧框的副作用仍不交还。 */
	function replayOutcomeNotice(page, status, text) {
		var outcome = classifyOutcome(status, text);
		if (outcome.text)
			return "已切换页面，" + submissionLabel(page) + outcome.text;
		return unconfirmedNotice(page, true);
	}

	/** 同一页面的评论框还在、但等待超时后才收到回执：把明确结论告知访客。 */
	function lateOutcomeNotice(page, status, text) {
		var outcome = classifyOutcome(status, text);
		if (outcome.text) return submissionLabel(page) + outcome.text;
		return submissionLabel(page) + "结果仍未确认，请回原文章核对。";
	}

	/** 超时结束时把「尚未确认」记在该评论框组件上：只有该框最近一次超时的仍是这次提交时，
	 *  迟到的明确回执才同步更新框内错误提示（不重放成功回调，避免清空访客后来输入的草稿）。 */
	function markPendingErrorState(page, key) {
		if (!page || !page.box || page.box.isConnected === false) return;
		var vm = null;
		try {
			vm = page.box.__vue__;
		} catch (_) {}
		if (!vm) return;
		try {
			vm.__tkGuardPendingSub = key;
		} catch (_) {}
	}

	/** 迟到回执到达且原页面仍在：更新原评论框的错误状态（仅当框仍挂载且仍是本次提交），
	 *  成功时刷新评论列表（原回复框已关掉也照样刷新），不重放 SDK 的成功回调。 */
	function syncLateOutcome(page, key, status, text) {
		if (!page || !pageAlive(page)) return;
		var outcome = classifyOutcome(status, text);
		if (outcome.kind === "unknown") return;
		var published = outcome.kind === "published";
		var vm = null;
		try {
			vm = (page.box && page.box.__vue__) || null;
		} catch (_) {}
		if (
			vm &&
			page.box.isConnected !== false &&
			vm.__tkGuardPendingSub === key
		) {
			var current = null;
			try {
				current = vm.errorMessage;
			} catch (_) {}
			if (
				typeof current === "string" &&
				current.indexOf(PENDING_REPLAY_TEXT) !== -1
			) {
				try {
					vm.errorMessage = published ? "" : outcome.text;
				} catch (_) {}
				try {
					vm.__tkGuardPendingSub = null;
				} catch (_) {}
			}
		}
		if (published) refreshCommentList(vm);
	}

	/** 迟到成功后刷新评论列表，但不重放 SDK 的成功回调（它会清空访客后来输入的草稿、
	 *  对回复框还会收起组件）。优先调用 Twikoo 评论根组件的 refreshPreservingState / initComments，
	 *  原回复框组件已移除时再从评论区根元素找回仍挂载的评论根组件。 */
	function refreshCommentList(vm) {
		var cur = null;
		try {
			cur = vm && vm.$parent;
		} catch (_) {}
		var depth = 0;
		while (cur && depth < 20) {
			depth += 1;
			if (typeof cur.refreshPreservingState === "function") {
				try {
					cur.refreshPreservingState();
					return true;
				} catch (_) {}
			}
			if (typeof cur.initComments === "function") {
				try {
					cur.initComments();
					return true;
				} catch (_) {}
			}
			try {
				cur = cur.$parent;
			} catch (_) {
				cur = null;
			}
		}
		var root = null;
		try {
			var el =
				(document.querySelector &&
					(document.querySelector("#twikoo .tk-comments") ||
						document.querySelector(".tk-comments"))) ||
				null;
			root =
				(el &&
					(el.__vue__ ||
						(el.__vueParentComponent && el.__vueParentComponent.proxy))) ||
				null;
		} catch (_) {}
		if (root) {
			if (typeof root.refreshPreservingState === "function") {
				try {
					root.refreshPreservingState();
					return true;
				} catch (_) {}
			}
			if (typeof root.initComments === "function") {
				try {
					root.initComments();
					return true;
				} catch (_) {}
			}
		}
		try {
			if (vm && typeof vm.$emit === "function") {
				vm.$emit("load");
				return true;
			}
		} catch (_) {}
		return false;
	}

	/** 超时结算后后台回执只保留轻量标识：按 boxId/token 找回当前仍有效的评论框状态 */
	function resolveLatePage(info) {
		var box = null;
		var boxClosed = false;
		if (
			info &&
			info.boxId &&
			Object.prototype.hasOwnProperty.call(boundBoxes, info.boxId)
		) {
			var entry = boundBoxes[info.boxId];
			if (entry && (!info.token || entry.token === info.token)) {
				box = entry.box || null;
				boxClosed =
					!!entry.closed || (!!entry.box && entry.box.isConnected === false);
			}
		}
		return {
			path: info ? info.path : location.pathname,
			excerpt: info ? info.excerpt : "",
			token: info ? info.token : null,
			boxId: info ? info.boxId : null,
			box: box,
			boxClosed: boxClosed,
		};
	}

	/** 重放被拦下的提交；token 为 null 时服务端会兜底复判 */
	function replay(xhr, rawBody, token, page, key) {
		if (page && cancelStale(xhr, page, key)) return;
		if (page && cancelClosed(xhr, page)) return;
		var headers = { "Content-Type": "application/json" };
		if (token) headers["X-Quality-Token"] = token;
		// 提交触发时的本地登录凭据快照：回执里的 accessToken 只在凭据未被改动时采纳
		var sentAccessToken =
			page && page.accessToken !== undefined
				? page.accessToken
				: readAccessToken();

		// 重放必须用安装拦截器之前保存的原生 fetch：window.fetch 已被下方拦截器替换，
		// 走全局 fetch 会被自己再次拦下，陷入「判定 → 重放 → 再判定」的循环，评论永远发不出去。
		var settled = false;
		// 已因等待超时按「未确认」结束过等待：之后真实回执到达时仍要把明确结论告知访客，
		// 并在原评论框仍有效时同步框内的错误状态
		var lateUnknown = false;
		// 超时结算后后台回执只剩轻量标识（路径、片段、页面令牌、评论框标识）
		var lateInfo = null;
		var timer = null;
		// 前台等待与后台回执分离：runGuard 只等到前台结算/超时（frontPromise），
		// 之后不再持有旧 XHR / 请求体 / 页面对象；后台请求继续接收迟到回执
		var frontFinished = false;
		var frontResolve = null;
		var frontPromise = new Promise(function (resolve) {
			frontResolve = resolve;
		});
		function finishFront() {
			if (frontFinished) return;
			frontFinished = true;
			if (frontResolve) frontResolve();
		}
		function settle(status, text) {
			if (settled) return;
			settled = true;
			if (timer) clearTimeout(timer);
			try {
				finalize(xhr, status, text);
			} finally {
				finishFront();
			}
		}
		// 超时后不再持有 page / DOM 节点 / 旧 XHR / 请求体，避免后台等待期间一直攥着它们
		function releaseReplayRefs() {
			page = null;
			xhr = null;
			rawBody = null;
		}
		// 不设「失败」超时：写库可能仍在进行，声称失败并提示重试会误导访客重复提交。
		// 但也不让评论框永远停在发送中：超过等待时限后告知「结果尚未确认」，
		// 提醒回原文章核对；重放请求本身继续在后台完成，迟到的回执到达时再把明确结论
		// （已发布成功 / 未发布及原因）通过页面提示与评论框提示告知访客，不再静默丢弃。
		timer = setTimeout(function () {
			if (settled) return;
			settled = true;
			lateUnknown = true;
			lateInfo = {
				path: page.path,
				excerpt: page.excerpt,
				token: page.token,
				boxId: page.boxId,
			};
			try {
				if (!pageAlive(page)) {
					showNotice(unconfirmedNotice(page, true), key);
					finalizeStale(xhr);
					return;
				}
				if (!receiverAlive(page)) {
					showNotice(
						submissionLabel(page) + "结果尚未确认，请稍后回原文章核对。",
						key,
					);
					finalizeStale(xhr);
					return;
				}
				setPendingMessage(PENDING_REPLAY_TEXT);
				markPendingErrorState(page, key);
				finalize(xhr, 200, JSON.stringify({ message: PENDING_REPLAY_TEXT }));
			} finally {
				releaseReplayRefs();
				finishFront();
			}
		}, REPLAY_NOTICE_MS);

		nativeFetch
			.call(window, PROXY_URL, {
				method: "POST",
				headers: headers,
				body: rawBody,
			})
			.then(function (resp) {
				return resp.text().then(function (text) {
					if (settled) {
						// 迟到回执：不改写本地登录凭据，只把明确结论（或仍未确认）告知访客
						if (lateUnknown) {
							lateUnknown = false;
							var latePage = resolveLatePage(lateInfo);
							var samePage = !(latePage && !pageAlive(latePage));
							showNotice(
								samePage
									? lateOutcomeNotice(latePage, resp.status, text)
									: replayOutcomeNotice(latePage, resp.status, text),
								key,
							);
							if (samePage) {
								// 等本轮微任务（含 SDK 的 catch 写入 errorMessage）结束后再同步原评论框/刷新列表
								setTimeout(function () {
									syncLateOutcome(latePage, key, resp.status, text);
								}, 0);
							}
						}
						return;
					}
					// 访客已离开发起提交的页面：不把回执交还已脱离文档的旧 Twikoo 实例
					// （成功回调可能清空共享草稿、覆盖新页面里刚输入的草稿），也不采纳回执里的令牌；
					// 但代理已给出的明确结论（成功 / 拒绝原因）要转述到当前页面；
					// 旧请求本身用失败终态结算，让 SDK 的发送任务收尾。
					if (page && !pageAlive(page)) {
						settled = true;
						if (timer) clearTimeout(timer);
						showNotice(replayOutcomeNotice(page, resp.status, text), key);
						finalizeStale(xhr);
						finishFront();
						return;
					}
					// 同一页面但原回复框已被关掉：同样不交还回执、不采纳令牌，把明确结论提示在当前页面，
					// 并结束旧请求（不触发旧组件的成功副作用）
					if (page && !receiverAlive(page)) {
						settled = true;
						if (timer) clearTimeout(timer);
						showNotice(lateOutcomeNotice(page, resp.status, text), key);
						finalizeStale(xhr);
						// 评论已发布但原回复框已关掉：列表仍要刷新（不把回执交给已移除的组件）
						if (classifyOutcome(resp.status, text).kind === "published") {
							var closedVm = null;
							try {
								closedVm = (page.box && page.box.__vue__) || null;
							} catch (_) {}
							refreshCommentList(closedVm);
						}
						finishFront();
						return;
					}
					// 与 SDK URL 模式一致：仅当本地登录凭据未被访客改动（登出/换号）时才保存
					// 回执里的 accessToken，供后续请求携带
					if (resp.status === 200 && readAccessToken() === sentAccessToken)
						adoptAccessToken(text);
					if (resp.status !== 200) {
						var outcome = classifyOutcome(resp.status, text);
						if (outcome.kind === "rejected" && outcome.message) {
							setPendingMessage(outcome.message);
							return settle(
								200,
								JSON.stringify({ message: outcome.message }),
							);
						}
						// 网关/上游超时（如 504）等不符合契约的回执不能说明是否已写入：
						// 不谎称「未发布」，提示回原文章核对
						setPendingMessage(PENDING_REPLAY_TEXT);
						return settle(
							200,
							JSON.stringify({ message: PENDING_REPLAY_TEXT }),
						);
					}
					settle(200, text);
				});
			})
			.catch(function () {
				if (settled) {
					if (lateUnknown) {
						lateUnknown = false;
						var catchLatePage = resolveLatePage(lateInfo);
						showNotice(
							catchLatePage && !pageAlive(catchLatePage)
								? unconfirmedNotice(catchLatePage, true)
								: unconfirmedNotice(catchLatePage, false),
							key,
						);
					}
					return;
				}
				if (page && !pageAlive(page)) {
					settled = true;
					if (timer) clearTimeout(timer);
					showNotice(unconfirmedNotice(page, true), key);
					finalizeStale(xhr);
					finishFront();
					return;
				}
				if (page && !receiverAlive(page)) {
					settled = true;
					if (timer) clearTimeout(timer);
					showNotice(unconfirmedNotice(page, false), key);
					finalizeStale(xhr);
					finishFront();
					return;
				}
				setPendingMessage("网络异常，请稍后重试");
				settle(200, JSON.stringify({ message: pendingMessage }));
			})
			.catch(function () {
				// 后台回执链路的兜底：任何异常都不能再冒泡回 runGuard 触发重放
				finishFront();
			});
		// 前台只等到结算/超时；后台请求继续接收迟到回执
		return frontPromise;
	}

	// ===================== 确认弹窗 =====================

	function showConfirm(verdict, page) {
		return new Promise(function (resolve) {
			var mask = document.createElement("div");
			mask.className = "tk-qg-mask";

			var dialog = document.createElement("div");
			dialog.className = "tk-qg-dialog";

			var title = document.createElement("div");
			title.className = "tk-qg-title";
			title.textContent =
				verdict.action === "confirm" && verdict.label === "spam"
					? "发布前确认"
					: "发布前确认";

			var text = document.createElement("div");
			text.className = "tk-qg-text";
			text.textContent =
				verdict.message || "这条评论可能不符合本站的评论规范，仍要发布吗？";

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
				// 弹窗挂在 body 上，Swup 换页不会把它带走：页面实例一变（或原回复框被关掉）就立刻关闭并取消
				if (!pageAlive(page) || !receiverAlive(page)) {
					finish(false);
					return;
				}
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
	// 身份查询必须有终止条件：挂起时按未登录继续走判定/放行，不能让被接管的提交一直悬着
	var IDENTITY_TIMEOUT_MS =
		Number(cfg.identityTimeoutMs) > 0 ? Number(cfg.identityTimeoutMs) : 4000;
	// 身份查询序号：只有最新一次查询、且在本次等待截止前返回的明确结果才写入会话缓存
	var identitySeq = 0;

	function resolveLoggedIn() {
		if (loggedIn !== null) return Promise.resolve(loggedIn);
		var get = null;
		try {
			get = window.__getIdentity;
		} catch (_) {}
		identitySeq += 1;
		var mySeq = identitySeq;
		var expired = false;
		var p;
		try {
			p =
				typeof get === "function"
					? get()
					: fetch("/api/comment-identity", {
							headers: { "cache-control": "no-cache" },
						}).then(function (r) {
							if (!r.ok) throw new Error("identity " + r.status);
							return r.json();
						});
		} catch (_) {
			p = Promise.reject(new Error("identity"));
		}
		// 只有「在本次等待截止前返回、仍是最新一次查询、且是服务端明确给出的对象结果」才写入缓存；
		// 超时后迟到的结果、查询失败（网络错误 / 非 2xx / 非对象）都不缓存，也不覆盖较新的结果。
		// 返回 true=已登录 / false=确认未登录 / null=身份未知（超时或查询失败）
		var tracked = Promise.resolve(p).then(function (identity) {
			if (
				!identity ||
				typeof identity !== "object" ||
				typeof identity.loggedIn !== "boolean"
			)
				return null;
			if (!expired && mySeq === identitySeq) loggedIn = identity.loggedIn;
			return identity.loggedIn;
		});
		return new Promise(function (resolve) {
			var timer = setTimeout(function () {
				expired = true;
				resolve(null);
			}, IDENTITY_TIMEOUT_MS);
			tracked.then(
				function (value) {
					if (expired) return;
					clearTimeout(timer);
					resolve(value === true || value === false ? value : null);
				},
				function () {
					if (expired) return;
					clearTimeout(timer);
					resolve(null);
				},
			);
		});
	}

	// ===================== 主流程 =====================

	function runGuard(xhr, rawBody, payload) {
		// 顺手释放同页已关闭评论框的节点引用、清掉旧页面实例的记录
		pruneBoundBoxes(window.__tkCommentPage || "");
		var page = capturePage(payload, xhr);
		// 这次提交的序号：同一条提交的页面提示按序号更新同一行，不同提交各占一行
		var key = nextSubmissionKey();
		// 载荷里的文章路径与当前页面不一致（旧实例迟到的提交）：直接取消，不请求判定
		if (!pageAlive(page)) return cancelStale(xhr, page, key);
		if (cancelClosed(xhr, page)) return;
		var text = stripTags(payload.comment || "");
		if (!text) return replay(xhr, rawBody, null, page, key);

		resolveLoggedIn()
			.then(function (isLoggedIn) {
				// 身份查询是异步的（最长数秒）：发出判定请求前复核页面与评论框是否仍有效，
				// 已失效的提交直接结束，不再把正文和文章地址发给判定接口
				if (!pageAlive(page)) return cancelStale(xhr, page, key);
				if (cancelClosed(xhr, page)) return;
				// 统一登录用户跳过前端门禁：无 token 重放，质量数值与拦不拦由服务端在提交时判定
				// 身份未知（查询超时/失败）也直接放行，不把正文与文章地址发给判定服务 ——
				// 既防止已登录用户被前台判定错误拦截，也保持 fail-open
				if (isLoggedIn !== false)
					return replay(xhr, rawBody, null, page, key);

				return withTimeout(
					fetch(GUARD_PATH, {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({
							text: payload.comment || "",
							url: payload.url || location.pathname,
						}),
					}).then(function (r) {
						return r.json();
					}),
					JUDGE_TIMEOUT_MS,
				)
					.then(function (verdict) {
						if (!pageAlive(page)) return cancelStale(xhr, page, key);
						if (cancelClosed(xhr, page)) return;
						if (!verdict || verdict.action === "pass") {
							return replay(xhr, rawBody, verdict && verdict.token, page, key);
						}

						if (verdict.action === "block") {
							var msg = verdict.message || "疑似商业广告或垃圾内容，已拦截。";
							setPendingMessage(msg);
							return finalize(xhr, 200, JSON.stringify({ message: msg }));
						}

						// confirm：弹窗确认（弹窗期间换页会由 showConfirm 的计时器关闭并取消）
						return showConfirm(verdict, page).then(function (ok) {
							if (!pageAlive(page)) return cancelStale(xhr, page, key);
							// 弹窗打开期间访客把原回复框关掉：showConfirm 的计时器会关闭弹窗并返回 false，
							// 此时按「回复框已关闭」安静结束，而不是把取消提示写进已移除的组件
							if (cancelClosed(xhr, page)) return;
							if (!ok) {
								var cancelMsg = "已取消发送，内容已为你保留。";
								setPendingMessage(cancelMsg);
								return finalize(
									xhr,
									200,
									JSON.stringify({ message: cancelMsg }),
								);
							}
							return replay(xhr, rawBody, verdict.token, page, key);
						});
					})
					.catch(function () {
						// fail-open：判定不可用就直接放行（页面已切换则取消）
						return replay(xhr, rawBody, null, page, key);
					});
			})
			.catch(function () {
				// 外层兜底：登录态解析异常也直接放行，绝不让提交悬死（页面已切换则取消）
				return replay(xhr, rawBody, null, page, key);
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

	/** 只改写 Vue 管理的文本节点的内容，不替换节点本身：
	 *  node.textContent = ... 会新建文本节点，Vue 之后对 errorMessage 的更新仍写到已脱离文档的旧节点上。 */
	function setErrorNodeText(node, text) {
		var child = node.firstChild;
		if (child && child.nodeType === 3) {
			child.nodeValue = text;
			return;
		}
		var kids = node.childNodes || [];
		for (var i = 0; i < kids.length; i++) {
			if (kids[i] && kids[i].nodeType === 3) {
				kids[i].nodeValue = text;
				return;
			}
		}
		node.textContent = text;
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
				setErrorNodeText(node, pendingMessage);
				node.setAttribute("data-tk-qg", "1");
				stopErrorWatch();
				return;
			}
		});
		errorObserver.observe(document.body, {
			childList: true,
			subtree: true,
			characterData: true,
		});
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
			// 同源 + 同路径才算同域代理请求（外部后端即使路径相同也不拦）；
			// 查询参数里允许带页面实例令牌 tk-page 与评论框标识 tk-box。
			if (
				resolved.origin === PROXY_ORIGIN &&
				resolved.pathname === PROXY_PATHNAME
			) {
				this.__tkProxyUrl = resolved.href;
				this.__tkPageToken =
					(resolved.searchParams && resolved.searchParams.get("tk-page")) ||
					null;
				this.__tkBoxId =
					(resolved.searchParams && resolved.searchParams.get("tk-box")) ||
					null;
			}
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
				if (
					resolved.origin === PROXY_ORIGIN &&
					resolved.pathname === PROXY_PATHNAME &&
					typeof body === "string"
				) {
					var parsed = JSON.parse(body);
					if (parsed && parsed.event === "COMMENT_SUBMIT") {
						return new Promise(function (resolve) {
							var fake = {
								readyState: 0,
								status: 0,
								responseText: "",
								onreadystatechange: null,
								__resolve: resolve,
								__tkPageToken:
									(resolved.searchParams &&
										resolved.searchParams.get("tk-page")) ||
									null,
								__tkBoxId:
									(resolved.searchParams &&
										resolved.searchParams.get("tk-box")) ||
									null,
							};
							var original = fake.onreadystatechange;
							fake.onreadystatechange = original;
							runGuard(fake, body, parsed);
							// runGuard 内部会调用 finalize → 触发我们的回调；这里兜底解析
							setTimeout(
								function () {
									if (fake.__settled) return;
									fake.__settled = true;
									resolve(
										new Response(fake.responseText || "{}", {
											status: fake.status || 200,
											headers: { "Content-Type": "application/json" },
										}),
									);
								},
								JUDGE_TIMEOUT_MS + CONFIRM_TIMEOUT_MS + 2000,
							);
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
			var el =
				document.querySelector("#twikoo .tk-comments") ||
				document.querySelector(".tk-comments");
			if (!el) return;

			injectQualityTags(el);

			var vm =
				el.__vue__ ||
				(el.__vueParentComponent && el.__vueParentComponent.proxy);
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

	// 换页（Swup 替换内容）后旧页面的评论框节点已脱离文档：立即释放引用，不等下一次发送
	var pageCleanupBound = false;

	function bindPageCleanup() {
		if (pageCleanupBound) return;
		var swup = window.swup;
		if (!swup || !swup.hooks || typeof swup.hooks.on !== "function") return;
		pageCleanupBound = true;
		swup.hooks.on("content:replace", function () {
			pruneBoundBoxes("");
		});
	}

	function boot() {
		injectStyle();
		// 捕获阶段监听：在 Twikoo 自己的点击 / 键盘处理（开始验证码等异步准备）之前记下提交意图
		document.addEventListener("click", onGuardClick, true);
		document.addEventListener("keyup", onGuardKeyUp, true);
		bindPageCleanup();
		if (!pageCleanupBound && typeof document.addEventListener === "function") {
			document.addEventListener("swup:enable", bindPageCleanup);
		}
	}

	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", boot, { once: true });
	} else {
		boot();
	}
})();
