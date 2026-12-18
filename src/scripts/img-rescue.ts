/**
 * GitHub 头像救援：
 *  - 全站任何 <img>（评论、侧栏账户、Issues、留言板、友链等）加载 GitHub 头像地址失败时，
 *    用多线路竞速找一个可用的镜像 / 代理地址替换 src；全部失败保持原样且不重试；
 *  - resolveGithubAvatar 供 Layout 的评论头像映射使用：先拿到可用地址再换 src，
 *    期间保留原占位（Twikoo 首字母头像）；带内存缓存与并发合并。
 * 第三方地址只来自 github-routes.ts；模块顶层不访问 window / document。
 */
import {
	avatarSizeBucket,
	githubAvatarRoutes,
	parseGithubAvatarUrl,
} from "./github-routes.ts";
import { raceImage } from "./route-race.ts";

const AVATAR_MEMORY_KEY = "qj-route:avatar";

/** 已解析结果：地址 → 胜出地址（null = 全部线路失败）。 */
const resolvedCache = new Map<string, string | null>();
/** 正在进行中的请求：同一个头像 + 尺寸只竞速一次。 */
const inflight = new Map<string, Promise<string | null>>();
/** 已救援过（成功 / 失败）的 img：同一个元素不再重试。 */
const rescued = new WeakSet<HTMLImageElement>();
let installed = false;

function normalizePx(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) && value > 0
		? value
		: 48;
}

function cacheKeyFor(
	who: { id?: string; login?: string },
	size: number,
): string {
	return `${who.id ? `id:${who.id}` : `login:${who.login}`}|${size}`;
}

/**
 * 解析一个 GitHub 头像地址到当前网络可用的地址。
 * 非 GitHub 头像地址返回 null；全部线路失败返回 null；永不抛错。
 */
export function resolveGithubAvatar(
	url: string,
	displayPx: number,
): Promise<string | null> {
	const who = parseGithubAvatarUrl(url);
	if (!who) return Promise.resolve(null);
	const size = avatarSizeBucket(normalizePx(displayPx));
	const key = cacheKeyFor(who, size);
	if (resolvedCache.has(key))
		return Promise.resolve(resolvedCache.get(key) ?? null);
	const pending = inflight.get(key);
	if (pending) return pending;

	const routes = githubAvatarRoutes(who, size);
	if (!routes.length) {
		resolvedCache.set(key, null);
		return Promise.resolve(null);
	}

	const task = raceImage(routes, { memoryKey: AVATAR_MEMORY_KEY })
		.then((result) => {
			const winner =
				result && typeof result.value === "string" && result.value
					? result.value
					: null;
			resolvedCache.set(key, winner);
			return winner;
		})
		.catch(() => {
			resolvedCache.set(key, null);
			return null;
		})
		.finally(() => {
			inflight.delete(key);
		});
	inflight.set(key, task);
	return task;
}

function displayPxOf(img: HTMLImageElement): number {
	try {
		const rect = img.getBoundingClientRect();
		if (rect.width > 0) return rect.width;
	} catch {
		/* ignore */
	}
	const attr = Number(img.getAttribute("width"));
	if (Number.isFinite(attr) && attr > 0) return attr;
	return 48;
}

async function rescueImage(img: HTMLImageElement, src: string): Promise<void> {
	const winner = await resolveGithubAvatar(src, displayPxOf(img));
	if (!winner) return;
	if (!img.isConnected) return;
	if (img.getAttribute("src") !== src) return; // 期间被页面改过，不覆盖
	if (winner === src) return;
	img.setAttribute("src", winner);
}

function tryRescue(img: HTMLImageElement): void {
	const src = img.getAttribute("src") || "";
	if (!src || rescued.has(img)) return;
	if (!parseGithubAvatarUrl(src)) return;
	// 先记录再异步救援：同一张图多次 error 也不会重复竞速
	rescued.add(img);
	void rescueImage(img, src);
}

/**
 * 在 document 捕获阶段监听 error：只处理 GitHub 头像地址且尚未救援过的 img。
 * 安装时顺带检查已经加载失败的 GitHub 头像（模块执行前就 error 的图片）。
 * 幂等，全局只装一次。
 */
export function installGithubImageRescue(): void {
	if (typeof document === "undefined") return;
	const g = globalThis as { __githubImageRescueInstalled?: boolean };
	if (installed || g.__githubImageRescueInstalled) return;
	installed = true;
	g.__githubImageRescueInstalled = true;
	document.addEventListener(
		"error",
		(event: Event) => {
			const target = event.target;
			if (target instanceof HTMLImageElement) tryRescue(target);
		},
		true,
	);
	try {
		document.querySelectorAll<HTMLImageElement>("img[src]").forEach((img) => {
			if (img.complete && img.naturalWidth === 0) tryRescue(img);
		});
	} catch {
		/* ignore */
	}
}
