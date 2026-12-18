/**
 * GitHub 相关地址拼装：头像、仓库接口、活跃度图。
 * 第三方线路只写在本文件的常量里，便于一眼看全、一处修改。
 *  - 大陆：镜像在前、直连在后；其它：直连在前；
 *  - 按用户名的头像绝不用 gh-proxy（经 gh-proxy 一律 404）；
 *  - 本模块顶层不访问 window / document / localStorage。
 */
import type { Route } from "./route-race.ts";

/** 第三方镜像节点（gh-proxy 系列）。顺序即竞速顺序（hk → v4 → cdn → 主站 → edgeone）。 */
const PROXY_NODES: ReadonlyArray<{ id: string; host: string }> = [
	{ id: "gh-hk", host: "hk.gh-proxy.org" },
	{ id: "gh-v4", host: "v4.gh-proxy.org" },
	{ id: "gh-cdn", host: "cdn.gh-proxy.org" },
	{ id: "gh-main", host: "gh-proxy.org" },
	{ id: "gh-edgeone", host: "edgeone.gh-proxy.org" },
];

const WSRV_ENDPOINT = "https://wsrv.nl/";
const AVATAR_ORIGIN = "https://avatars.githubusercontent.com";
const GITHUB_ORIGIN = "https://github.com";
const API_ORIGIN = "https://api.github.com";
const CHART_ORIGIN = "https://ghchart.rshah.org";

const MAINLAND_ZONES = new Set([
	"Asia/Shanghai",
	"Asia/Urumqi",
	"Asia/Chongqing",
	"Asia/Harbin",
	"PRC",
]);
const AVATAR_BUCKETS = [48, 64, 96, 128, 192, 256];
const LOGIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const REPO_RE = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/;

/** 大概率在中国大陆（只用来决定线路顺序）。 */
export function isLikelyMainland(): boolean {
	try {
		const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
		return typeof tz === "string" && MAINLAND_ZONES.has(tz);
	} catch {
		return false;
	}
}

function defaultDpr(): number {
	try {
		const d = (globalThis as { devicePixelRatio?: unknown }).devicePixelRatio;
		return typeof d === "number" && Number.isFinite(d) && d > 0 ? d : 1;
	} catch {
		return 1;
	}
}

/** 头像尺寸档：48/64/96/128/192/256 里第一个 ≥ cssPx×dpr 的，最大 256。 */
export function avatarSizeBucket(cssPx: number, dpr?: number): number {
	const ratio =
		typeof dpr === "number" && Number.isFinite(dpr) && dpr > 0
			? dpr
			: defaultDpr();
	const base =
		typeof cssPx === "number" && Number.isFinite(cssPx) && cssPx > 0
			? cssPx
			: 0;
	const need = base * ratio;
	for (const size of AVATAR_BUCKETS) {
		if (size >= need) return size;
	}
	return 256;
}

function normalizeLogin(value: unknown): string | null {
	if (typeof value !== "string") return null;
	return LOGIN_RE.test(value) ? value : null;
}

function normalizeId(value: unknown): string | null {
	if (typeof value === "number" && Number.isInteger(value) && value >= 0)
		return String(value);
	if (typeof value === "string" && /^\d+$/.test(value)) return value;
	return null;
}

function normalizeSize(value: unknown): number {
	if (typeof value === "number" && Number.isFinite(value) && value > 0)
		return Math.round(value);
	return 48;
}

function wsrvUrl(
	target: string,
	params: ReadonlyArray<[string, string | number]>,
): string {
	const query = params
		.map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
		.join("&");
	return `${WSRV_ENDPOINT}?url=${encodeURIComponent(target)}${query ? `&${query}` : ""}`;
}

function proxyRoutes(target: string): Route[] {
	return PROXY_NODES.map((node) => ({
		id: node.id,
		url: `https://${node.host}/${target}`,
	}));
}

/** 头像（按编号）顺序（M1 复测后定稿）：大陆镜像在前，其它直连在前。 */
function orderAvatarRoutes(
	proxies: Route[],
	wsrv: Route,
	direct: Route,
	mainland: boolean,
): Route[] {
	const [hk, v4, cdn, main, edgeone] = proxies;
	if (mainland) {
		return [hk, v4, wsrv, main, cdn, edgeone, direct];
	}
	return [direct, wsrv, hk, v4, main, cdn, edgeone];
}

/** 仓库接口顺序（M1 复测后定稿）：大陆镜像在前，其它直连在前。 */
function orderApiRoutes(
	proxies: Route[],
	direct: Route,
	mainland: boolean,
): Route[] {
	const [hk, v4, cdn, main, edgeone] = proxies;
	if (mainland) {
		return [hk, v4, main, direct, cdn, edgeone];
	}
	return [direct, hk, v4, main, cdn, edgeone];
}

/**
 * 只认 https 的 avatars.githubusercontent.com/u/<id> 和 github.com/<login>.png。
 * 其它地址返回 null。
 */
export function parseGithubAvatarUrl(
	url: string,
): { id?: string; login?: string } | null {
	if (typeof url !== "string") return null;
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return null;
	}
	if (parsed.protocol !== "https:") return null;
	if (parsed.username || parsed.password) return null;
	const host = parsed.hostname.toLowerCase();
	if (host === "avatars.githubusercontent.com") {
		const m = /^\/u\/(\d+)\/?$/.exec(parsed.pathname);
		return m ? { id: m[1] } : null;
	}
	if (host === "github.com") {
		const m = /^\/([^/]+)\.png$/.exec(parsed.pathname);
		if (!m) return null;
		const login = normalizeLogin(m[1]);
		return login ? { login } : null;
	}
	return null;
}

/** 头像多线路：有编号按编号（镜像 + wsrv + 直连）；只有用户名只给 wsrv + 直连。 */
export function githubAvatarRoutes(
	who: { id?: string | number; login?: string },
	size: number,
): Route[] {
	const s = normalizeSize(size);
	const mainland = isLikelyMainland();
	const id = normalizeId(who?.id);
	if (id) {
		const target = `${AVATAR_ORIGIN}/u/${id}?v=4&s=${s}`;
		const proxies = proxyRoutes(target);
		const wsrv: Route = {
			id: "wsrv",
			url: wsrvUrl(target, [
				["w", s],
				["h", s],
				["fit", "cover"],
				["output", "webp"],
			]),
		};
		const direct: Route = { id: "direct", url: target };
		return orderAvatarRoutes(proxies, wsrv, direct, mainland);
	}
	const login = normalizeLogin(who?.login);
	if (!login) return [];
	const target = `${GITHUB_ORIGIN}/${login}.png?size=${s}`;
	const wsrv: Route = {
		id: "wsrv",
		url: wsrvUrl(target, [
			["w", s],
			["h", s],
			["fit", "cover"],
			["output", "webp"],
		]),
	};
	const direct: Route = { id: "direct", url: target };
	return mainland ? [wsrv, direct] : [direct, wsrv];
}

/** 仓库接口多线路：repo 必须是 owner/name（字母数字 _ . -），否则返回 []。 */
export function githubApiRoutes(repo: string): Route[] {
	if (typeof repo !== "string") return [];
	const m = REPO_RE.exec(repo);
	if (!m) return [];
	const [owner, name] = [m[1], m[2]];
	if (owner === "." || owner === ".." || name === "." || name === "..")
		return [];
	const target = `${API_ORIGIN}/repos/${repo}`;
	const proxies = proxyRoutes(target);
	const direct: Route = { id: "direct", url: target };
	return orderApiRoutes(proxies, direct, isLikelyMainland());
}

/** 活跃度图多线路：固定顺序 wsrv.nl 转 PNG 在前、直连 SVG 在后。 */
export function githubChartRoutes(user: string, width: number): Route[] {
	const login = normalizeLogin(user);
	if (!login) return [];
	if (typeof width !== "number" || !Number.isFinite(width) || width <= 0)
		return [];
	const w = Math.round(width);
	const target = `${CHART_ORIGIN}/${login}`;
	const wsrv: Route = {
		id: "wsrv",
		url: wsrvUrl(target, [
			["w", w],
			["output", "png"],
		]),
	};
	const direct: Route = { id: "direct", url: target };
	return [wsrv, direct];
}
