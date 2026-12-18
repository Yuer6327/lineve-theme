/**
 * 天气组件的定位辅助模块（可被 Node 直接 import 测试）。
 *
 * 约束：
 *  - 模块顶层不访问 window / document / localStorage；
 *  - 只使用可擦除的 TypeScript 语法，相对导入带 .ts 后缀；
 *  - 第三方线路全部集中在下面的常量里。
 */

import { type Route, raceJson } from "./route-race.ts";

export type GeoSource = "ipwho" | "ipinfo" | "ipsb" | "geojs" | "geo";

export interface GeoPoint {
	latitude: number;
	longitude: number;
	city: string | null;
	country: string | null;
	source: string;
}

export interface CachedGeoPoint extends GeoPoint {
	precise: boolean;
}

export const GEO_CACHE_KEY = "weather-geo-v2";
export const GEO_CACHE_TTL = 6 * 60 * 60 * 1000;

const GEOCODING_API = "https://geocoding-api.open-meteo.com/v1/search";
const LOCAL_GEO_ROUTE = "/api/geo";

/** 第三方 IP 定位线路（竞速顺序；记忆排序会调整实际顺序）。 */
export const GEO_ROUTES: Route[] = [
	{ id: "ipwho", url: "https://ipwho.is/?lang=zh-CN" },
	{ id: "ipinfo", url: "https://ipinfo.io/json" },
	{ id: "ipsb", url: "https://api.ip.sb/geoip" },
	{ id: "geojs", url: "https://get.geojs.io/v1/ip/geo.json" },
];

function isObject(v: unknown): v is Record<string, unknown> {
	return !!v && typeof v === "object" && !Array.isArray(v);
}

function toNumber(v: unknown): number | null {
	if (typeof v === "number") return Number.isFinite(v) ? v : null;
	if (typeof v === "string") {
		const s = v.trim();
		if (!s) return null;
		if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)) return null;
		const n = Number(s);
		return Number.isFinite(n) ? n : null;
	}
	return null;
}

function validCoords(lat: number | null, lon: number | null): boolean {
	return (
		typeof lat === "number" &&
		typeof lon === "number" &&
		Number.isFinite(lat) &&
		Number.isFinite(lon) &&
		lat >= -90 &&
		lat <= 90 &&
		lon >= -180 &&
		lon <= 180
	);
}

function cleanText(v: unknown): string | null {
	if (typeof v !== "string") return null;
	const s = v.trim();
	return s ? s : null;
}

/**
 * 把各定位来源的返回统一成 { latitude, longitude, city, country, source }。
 * 任何缺字段或非法值返回 null。
 */
export function normalizeGeo(source: string, raw: unknown): GeoPoint | null {
	if (!isObject(raw)) return null;
	let lat: number | null;
	let lon: number | null;
	switch (source) {
		case "ipwho":
		case "geo":
			if (raw.success === false) return null;
			lat = toNumber(raw.latitude);
			lon = toNumber(raw.longitude);
			break;
		case "ipinfo": {
			const loc = raw.loc;
			if (typeof loc !== "string") return null;
			const parts = loc.split(",");
			if (parts.length !== 2) return null;
			lat = toNumber(parts[0]);
			lon = toNumber(parts[1]);
			break;
		}
		case "ipsb":
		case "geojs":
			lat = toNumber(raw.latitude);
			lon = toNumber(raw.longitude);
			break;
		default:
			return null;
	}
	if (!validCoords(lat, lon)) return null;
	return {
		latitude: lat as number,
		longitude: lon as number,
		city: cleanText(raw.city),
		country: cleanText(raw.country),
		source,
	};
}

/** 两点球面距离（公里）。坐标非法时返回 Infinity。 */
export function distanceKm(
	a: { latitude: number; longitude: number },
	b: { latitude: number; longitude: number },
): number {
	if (!isObject(a) || !isObject(b)) return Number.POSITIVE_INFINITY;
	const la = toNumber(a.latitude);
	const lo = toNumber(a.longitude);
	const lb = toNumber(b.latitude);
	const lob = toNumber(b.longitude);
	if (!validCoords(la, lo) || !validCoords(lb, lob))
		return Number.POSITIVE_INFINITY;
	const rad = Math.PI / 180;
	const dLat = ((lb as number) - (la as number)) * rad;
	const dLon = ((lob as number) - (lo as number)) * rad;
	const s1 = Math.sin(dLat / 2);
	const s2 = Math.sin(dLon / 2);
	const h =
		s1 * s1 +
		Math.cos((la as number) * rad) * Math.cos((lb as number) * rad) * s2 * s2;
	return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 全部字符都在 ASCII 范围内（用来判断城市名是否还是英文）。 */
export function isAscii(s: unknown): boolean {
	if (typeof s !== "string") return false;
	for (let i = 0; i < s.length; i++) {
		if (s.charCodeAt(i) > 0x7f) return false;
	}
	return true;
}

function readStorage(): Storage | null {
	try {
		const ls = (globalThis as { localStorage?: Storage }).localStorage;
		return ls && typeof ls.getItem === "function" ? ls : null;
	} catch {
		return null;
	}
}

/** 读取定位缓存；过期或损坏返回 null。 */
export function readGeoCache(): CachedGeoPoint | null {
	try {
		const ls = readStorage();
		if (!ls) return null;
		const raw = ls.getItem(GEO_CACHE_KEY);
		if (!raw) return null;
		const obj: unknown = JSON.parse(raw);
		if (!isObject(obj)) return null;
		const t = obj.t;
		if (typeof t !== "number" || !Number.isFinite(t)) return null;
		const age = Date.now() - t;
		if (!(age >= 0 && age <= GEO_CACHE_TTL)) return null;
		const lat = toNumber(obj.latitude);
		const lon = toNumber(obj.longitude);
		if (!validCoords(lat, lon)) return null;
		if (typeof obj.precise !== "boolean") return null;
		if (
			obj.city !== null &&
			obj.city !== undefined &&
			typeof obj.city !== "string"
		)
			return null;
		if (
			obj.country !== null &&
			obj.country !== undefined &&
			typeof obj.country !== "string"
		)
			return null;
		return {
			latitude: lat as number,
			longitude: lon as number,
			city: cleanText(obj.city),
			country: cleanText(obj.country),
			source: typeof obj.source === "string" ? obj.source : "",
			precise: obj.precise,
		};
	} catch {
		return null;
	}
}

/** 写入定位缓存（6 小时有效）。返回是否写入成功。 */
export function writeGeoCache(
	point: CachedGeoPoint | (GeoPoint & { precise?: boolean }),
): boolean {
	try {
		if (!isObject(point)) return false;
		const lat = toNumber(point.latitude);
		const lon = toNumber(point.longitude);
		if (!validCoords(lat, lon)) return false;
		const ls = readStorage();
		if (!ls || typeof ls.setItem !== "function") return false;
		const entry = {
			latitude: lat as number,
			longitude: lon as number,
			city: cleanText(point.city),
			country: cleanText(point.country),
			source: typeof point.source === "string" ? point.source : "",
			precise: Boolean(point.precise),
			t: Date.now(),
		};
		ls.setItem(GEO_CACHE_KEY, JSON.stringify(entry));
		return true;
	} catch {
		return false;
	}
}

export type WeatherStartPlan = "precise-cache" | "auto" | "settings";

/**
 * 页面加载且没有天气缓存时，决定天气组件的启动方式：
 *  - 有精确位置缓存（precise cache）时始终优先使用（不受 autoLocate 开关影响）；
 *  - autoLocate 为 true 时按 IP / 已授权 GPS 自动定位（原有行为）；
 *  - autoLocate 为 false 时直接显示设置面板（手动搜索城市 / 点击「精确定位」）。
 */
export function resolveWeatherStart(
	cachedGeo: CachedGeoPoint | null,
	autoLocate: boolean,
): WeatherStartPlan {
	if (cachedGeo && cachedGeo.precise) return "precise-cache";
	return autoLocate ? "auto" : "settings";
}

function validGeoPayload(d: unknown): boolean {
	return (
		normalizeGeo("ipwho", d) !== null || normalizeGeo("ipinfo", d) !== null
	);
}

/**
 * IP 定位：先单试同域 /api/geo（超时 2.5 秒），失败再并发竞速第三方线路。
 * 全部失败返回 null，不抛错。
 */
export async function locateByIp(): Promise<GeoPoint | null> {
	try {
		const local = await raceJson<unknown>(
			[{ id: "geo", url: LOCAL_GEO_ROUTE }],
			{
				timeout: 2500,
				validate: (d) => normalizeGeo("geo", d) !== null,
			},
		);
		if (local) {
			const point = normalizeGeo("geo", local.value);
			if (point) return point;
		}
	} catch {
		/* 继续走第三方 */
	}
	try {
		const raced = await raceJson<unknown>(GEO_ROUTES, {
			stagger: 600,
			memoryKey: "qj-route:geo",
			validate: validGeoPayload,
		});
		if (!raced) return null;
		const point = normalizeGeo(raced.route.id, raced.value);
		if (point) return point;
		const fallback =
			normalizeGeo("ipinfo", raced.value) || normalizeGeo("ipwho", raced.value);
		return fallback;
	} catch {
		return null;
	}
}

/**
 * 英文城市名转中文：按名字查 open-meteo 地理编码（language=zh），
 * 取 80km 内最近的一条结果。3.5 秒超时；失败返回 null。
 * 城市本身已不是 ASCII 时直接返回原城市名。
 */
export async function chineseCityName(
	point: {
		latitude: number;
		longitude: number;
		city: string | null;
	} | null,
): Promise<string | null> {
	if (!point || typeof point.city !== "string") return null;
	const city = point.city.trim();
	if (!city) return null;
	if (!isAscii(city)) return city;

	const controller =
		typeof AbortController !== "undefined" ? new AbortController() : null;
	let timer: ReturnType<typeof setTimeout> | null = null;
	const timeout = new Promise<null>((resolve) => {
		timer = setTimeout(() => {
			try {
				controller?.abort();
			} catch {
				/* ignore */
			}
			resolve(null);
		}, 3500);
	});

	const work = (async (): Promise<string | null> => {
		try {
			const url = `${GEOCODING_API}?name=${encodeURIComponent(city)}&count=5&language=zh`;
			const resp = await fetch(url, {
				signal: controller ? controller.signal : undefined,
				credentials: "omit",
				referrerPolicy: "no-referrer",
			});
			if (!resp || resp.ok === false) return null;
			const data: unknown = await resp.json();
			if (!isObject(data) || !Array.isArray(data.results)) return null;
			let best: string | null = null;
			let bestDist = Number.POSITIVE_INFINITY;
			for (const item of data.results) {
				if (!isObject(item)) continue;
				const lat = toNumber(item.latitude);
				const lon = toNumber(item.longitude);
				if (!validCoords(lat, lon)) continue;
				const name = cleanText(item.name);
				if (!name) continue;
				const d = distanceKm(point, {
					latitude: lat as number,
					longitude: lon as number,
				});
				if (d <= 80 && d < bestDist) {
					bestDist = d;
					best = name;
				}
			}
			return best;
		} catch {
			return null;
		}
	})();

	try {
		return await Promise.race([work, timeout]);
	} finally {
		if (timer) clearTimeout(timer);
	}
}
