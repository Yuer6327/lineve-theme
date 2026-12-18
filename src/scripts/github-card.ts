/**
 * GitHub 卡片运行时（替代 rehype 插件里的内联 script）。
 *  - 对 root 内每个 a.card-github[data-repo] 幂等处理（data-gc-state 标记）；
 *  - 先读 localStorage 缓存 qj-gh-card:<repo>（12 小时有效；超过 1 小时后台刷新）；
 *  - 仓库接口多线路竞速（raceJson + githubApiRoutes，记忆键 qj-route:api）；
 *  - 头像按 owner.id 多线路竞速（raceImage + githubAvatarRoutes），胜出后再设背景图；
 *  - 第三方数据先校验再用，所有文字用 textContent 写入。
 */

import {
	avatarSizeBucket,
	githubApiRoutes,
	githubAvatarRoutes,
} from "./github-routes.ts";
import { type Route, raceImage, raceJson } from "./route-race.ts";

type CardData = {
	description: string | null;
	language: string | null;
	stars: number;
	forks: number;
	license: string | null;
	ownerId: string | number;
};

type CacheEntry = { at: number; data: CardData };

const CACHE_PREFIX = "qj-gh-card:";
const CACHE_TTL = 12 * 60 * 60 * 1000;
const REFRESH_AFTER = 60 * 60 * 1000;
const API_MEMORY_KEY = "qj-route:api";
const AVATAR_MEMORY_KEY = "qj-route:avatar";

/** 头像地址只认 https 且主机在白名单内。 */
const AVATAR_HOSTS = new Set([
	"hk.gh-proxy.org",
	"v4.gh-proxy.org",
	"cdn.gh-proxy.org",
	"gh-proxy.org",
	"edgeone.gh-proxy.org",
	"wsrv.nl",
	"avatars.githubusercontent.com",
	"github.com",
]);

const COMPACT = new Intl.NumberFormat("en-us", {
	notation: "compact",
	maximumFractionDigits: 1,
});

function isRecord(v: unknown): v is Record<string, unknown> {
	return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function getStorage(): Storage | null {
	try {
		const s = (globalThis as { localStorage?: Storage }).localStorage;
		return s ?? null;
	} catch {
		return null;
	}
}

/** 接口返回校验：星标、fork 是数字，owner.id 是数字或字符串。 */
function validateRepoData(d: unknown): boolean {
	if (!isRecord(d)) return false;
	if (
		typeof d.stargazers_count !== "number" ||
		!Number.isFinite(d.stargazers_count)
	)
		return false;
	if (typeof d.forks !== "number" || !Number.isFinite(d.forks)) return false;
	if (!isRecord(d.owner)) return false;
	const id = d.owner.id;
	return (
		(typeof id === "number" && Number.isFinite(id)) ||
		(typeof id === "string" && id.length > 0)
	);
}

/** 只抽出展示用字段，第三方多余字段不进缓存也不进页面。 */
function toCardData(d: Record<string, unknown>): CardData {
	const owner = d.owner as Record<string, unknown>;
	let license: string | null = null;
	const lic = d.license;
	if (
		isRecord(lic) &&
		typeof lic.spdx_id === "string" &&
		lic.spdx_id.length > 0
	)
		license = lic.spdx_id;
	return {
		description: typeof d.description === "string" ? d.description : null,
		language: typeof d.language === "string" ? d.language : null,
		stars: d.stargazers_count as number,
		forks: d.forks as number,
		license,
		ownerId: owner.id as string | number,
	};
}

function validCardData(v: unknown): v is CardData {
	if (!isRecord(v)) return false;
	if (v.description !== null && typeof v.description !== "string") return false;
	if (v.language !== null && typeof v.language !== "string") return false;
	if (v.license !== null && typeof v.license !== "string") return false;
	if (typeof v.stars !== "number" || !Number.isFinite(v.stars)) return false;
	if (typeof v.forks !== "number" || !Number.isFinite(v.forks)) return false;
	const id = v.ownerId;
	return (
		(typeof id === "number" && Number.isFinite(id)) ||
		(typeof id === "string" && id.length > 0)
	);
}

function readCache(repo: string): CacheEntry | null {
	try {
		const store = getStorage();
		if (!store) return null;
		const raw = store.getItem(CACHE_PREFIX + repo);
		if (!raw) return null;
		const parsed: unknown = JSON.parse(raw);
		if (!isRecord(parsed)) return null;
		if (typeof parsed.at !== "number" || !Number.isFinite(parsed.at))
			return null;
		if (!validCardData(parsed.data)) return null;
		const age = Date.now() - parsed.at;
		if (age < 0 || age >= CACHE_TTL) return null;
		const d = parsed.data;
		return {
			at: parsed.at,
			data: {
				description: d.description,
				language: d.language,
				stars: d.stars,
				forks: d.forks,
				license: d.license,
				ownerId: d.ownerId,
			},
		};
	} catch {
		return null;
	}
}

function writeCache(repo: string, data: CardData): void {
	try {
		const store = getStorage();
		if (!store) return;
		const entry: CacheEntry = { at: Date.now(), data };
		store.setItem(CACHE_PREFIX + repo, JSON.stringify(entry));
	} catch {
		/* localStorage 不可用 / 配额满：忽略 */
	}
}

function formatCount(n: number): string {
	try {
		return COMPACT.format(n).replaceAll("\u202f", "");
	} catch {
		return String(n);
	}
}

function isAllowedAvatarUrl(url: string): boolean {
	try {
		const u = new URL(url);
		return (
			u.protocol === "https:" &&
			!u.username &&
			!u.password &&
			AVATAR_HOSTS.has(u.hostname.toLowerCase())
		);
	} catch {
		return false;
	}
}

function setText(card: HTMLElement, selector: string, text: string): void {
	const el = card.querySelector<HTMLElement>(selector);
	if (el) el.textContent = text;
}

function startAvatar(card: HTMLElement, ownerId: string | number): void {
	if (card.dataset.gcAvatar) return;
	const el = card.querySelector<HTMLElement>(".gc-avatar");
	if (!el) return;
	card.dataset.gcAvatar = "loading";

	let cssPx = 20;
	try {
		const rect = el.getBoundingClientRect();
		if (rect && Number.isFinite(rect.width) && rect.width > 0)
			cssPx = rect.width;
	} catch {
		/* 量不到就用 20px */
	}
	let dpr = 1;
	try {
		const d = (globalThis as { devicePixelRatio?: unknown }).devicePixelRatio;
		if (typeof d === "number" && Number.isFinite(d) && d > 0) dpr = d;
	} catch {
		dpr = 1;
	}
	const size = avatarSizeBucket(cssPx, dpr);
	const routes: Route[] = githubAvatarRoutes({ id: ownerId }, size);
	if (routes.length === 0) {
		card.dataset.gcAvatar = "error";
		return;
	}
	raceImage(routes, { memoryKey: AVATAR_MEMORY_KEY })
		.then((win) => {
			if (!win || !isAllowedAvatarUrl(win.value)) {
				card.dataset.gcAvatar = "error";
				return;
			}
			const safe = win.value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
			el.style.backgroundImage = `url("${safe}")`;
			el.style.backgroundColor = "transparent";
			el.dataset.avatarLoaded = "";
			card.dataset.gcAvatar = "done";
		})
		.catch(() => {
			card.dataset.gcAvatar = "error";
		});
}

function renderCard(card: HTMLElement, data: CardData): void {
	const cleaned =
		typeof data.description === "string"
			? data.description.replace(/:[a-zA-Z0-9_]+:/g, "")
			: "";
	setText(card, ".gc-description", cleaned || "Description not set");
	setText(
		card,
		".gc-language",
		typeof data.language === "string" ? data.language : "",
	);
	setText(card, ".gc-stars", formatCount(data.stars));
	setText(card, ".gc-forks", formatCount(data.forks));
	setText(card, ".gc-license", data.license || "no-license");
	card.classList.remove("fetch-waiting", "fetch-error");
	startAvatar(card, data.ownerId);
}

function failCard(card: HTMLElement): void {
	card.classList.remove("fetch-waiting");
	card.classList.add("fetch-error");
	card.dataset.gcState = "error";
	console.warn(`[GITHUB-CARD] 仓库信息加载失败：${card.dataset.repo ?? ""}`);
}

async function refreshCard(card: HTMLElement, repo: string): Promise<boolean> {
	const routes = githubApiRoutes(repo);
	if (routes.length === 0) return false;
	const result = await raceJson<Record<string, unknown>>(routes, {
		memoryKey: API_MEMORY_KEY,
		validate: validateRepoData,
	});
	if (!result) return false;
	const data = toCardData(result.value);
	writeCache(repo, data);
	renderCard(card, data);
	return true;
}

async function setupCard(card: HTMLElement): Promise<void> {
	if (card.dataset.gcState) return;
	card.dataset.gcState = "loading";
	const repo = (card.dataset.repo ?? "").trim();
	if (!repo) {
		failCard(card);
		return;
	}

	const cached = readCache(repo);
	if (cached) {
		renderCard(card, cached.data);
		card.dataset.gcState = "done";
		if (Date.now() - cached.at >= REFRESH_AFTER) {
			// 后台刷新：失败保持缓存展示，不进入失败态
			void refreshCard(card, repo).catch(() => {});
		}
		return;
	}

	try {
		const ok = await refreshCard(card, repo);
		if (ok) card.dataset.gcState = "done";
		else failCard(card);
	} catch {
		failCard(card);
	}
}

/** 对 root 内每个 a.card-github[data-repo] 幂等处理。 */
export function installGithubCards(root?: ParentNode): void {
	try {
		const scope: ParentNode | null =
			root ?? (typeof document !== "undefined" ? document : null);
		if (!scope || typeof scope.querySelectorAll !== "function") return;
		const cards = scope.querySelectorAll<HTMLElement>(
			"a.card-github[data-repo]",
		);
		cards.forEach((card) => {
			void setupCard(card);
		});
	} catch {
		/* 静默 */
	}
}
