/**
 * 多线路竞速（图片 / JSON）。
 *  - 按记忆排序：24 小时内的胜者排最前；10 分钟内失败过的排最后；
 *  - 错峰启动（默认间隔 700ms、默认超时 8000ms），上一条失败立刻开下一条；
 *  - 第一个成功的胜出，其余取消（AbortController / 清空 img.src 并摘回调）；
 *  - 全部失败返回 null，永不抛错；
 *  - 模块顶层不碰 window / document / localStorage，Node 可直接 import 测试。
 */

export type Route = { id: string; url: string };

export type RaceOptions = {
	memoryKey?: string;
	stagger?: number;
	timeout?: number;
	memoryTtl?: number;
};

export type RaceResult<T> = { route: Route; value: T };

const DEFAULT_STAGGER = 700;
const DEFAULT_TIMEOUT = 8000;
const DEFAULT_MEMORY_TTL = 24 * 60 * 60 * 1000;
const FAIL_WINDOW = 10 * 60 * 1000;

type Memory = {
	winner?: { id: string; at: number };
	failed?: Record<string, number>;
};

function getStorage(): Storage | null {
	try {
		const s = (globalThis as { localStorage?: Storage }).localStorage;
		return s ?? null;
	} catch {
		return null;
	}
}

function readMemory(memoryKey: string): Memory {
	try {
		const store = getStorage();
		if (!store) return {};
		const raw = store.getItem(memoryKey);
		if (!raw) return {};
		const parsed: unknown = JSON.parse(raw);
		if (!parsed || typeof parsed !== "object") return {};
		const obj = parsed as Record<string, unknown>;
		const mem: Memory = {};
		const w = obj.winner;
		if (w && typeof w === "object") {
			const win = w as Record<string, unknown>;
			if (
				typeof win.id === "string" &&
				typeof win.at === "number" &&
				Number.isFinite(win.at)
			) {
				mem.winner = { id: win.id, at: win.at };
			}
		}
		const f = obj.failed;
		if (f && typeof f === "object" && !Array.isArray(f)) {
			const failed: Record<string, number> = {};
			for (const [id, at] of Object.entries(f as Record<string, unknown>)) {
				if (typeof at === "number" && Number.isFinite(at)) failed[id] = at;
			}
			mem.failed = failed;
		}
		return mem;
	} catch {
		return {};
	}
}

function writeMemory(memoryKey: string, mem: Memory): void {
	try {
		const store = getStorage();
		if (!store) return;
		store.setItem(memoryKey, JSON.stringify(mem));
	} catch {
		/* localStorage 不可用 / 配额满：静默忽略 */
	}
}

function pruneFailed(
	failed: Record<string, number>,
	now: number,
): Record<string, number> {
	const kept: Record<string, number> = {};
	for (const [id, at] of Object.entries(failed)) {
		if (now - at >= 0 && now - at <= FAIL_WINDOW) kept[id] = at;
	}
	return kept;
}

function recordSuccess(memoryKey: string, routeId: string): void {
	const mem = readMemory(memoryKey);
	const now = Date.now();
	mem.winner = { id: routeId, at: now };
	if (mem.failed) {
		delete mem.failed[routeId];
		mem.failed = pruneFailed(mem.failed, now);
	}
	writeMemory(memoryKey, mem);
}

function recordFailure(memoryKey: string, routeId: string): void {
	const mem = readMemory(memoryKey);
	const now = Date.now();
	const failed = pruneFailed(mem.failed ?? {}, now);
	failed[routeId] = now;
	mem.failed = failed;
	if (mem.winner && mem.winner.id === routeId) delete mem.winner;
	writeMemory(memoryKey, mem);
}

/**
 * 记忆排序：近期胜者排最前；10 分钟内失败过的排最后；其余保持原顺序。
 * 不修改传入数组。
 */
export function orderByMemory(
	routes: Route[],
	memoryKey?: string,
	memoryTtl: number = DEFAULT_MEMORY_TTL,
): Route[] {
	if (!Array.isArray(routes)) return [];
	const list = routes.slice();
	if (!memoryKey || list.length < 2) return list;

	const mem = readMemory(memoryKey);
	const now = Date.now();

	let winnerId: string | null = null;
	if (mem.winner) {
		const age = now - mem.winner.at;
		const ttl =
			typeof memoryTtl === "number" &&
			Number.isFinite(memoryTtl) &&
			memoryTtl > 0
				? memoryTtl
				: DEFAULT_MEMORY_TTL;
		if (age >= 0 && age < ttl) winnerId = mem.winner.id;
	}

	const failedIds = new Set<string>();
	if (mem.failed) {
		for (const [id, at] of Object.entries(mem.failed)) {
			const age = now - at;
			if (age >= 0 && age <= FAIL_WINDOW) failedIds.add(id);
		}
	}

	let winner: Route | null = null;
	const rest: Route[] = [];
	for (const route of list) {
		if (!winner && winnerId && route.id === winnerId) {
			winner = route;
			continue;
		}
		rest.push(route);
	}
	const normal: Route[] = [];
	const failed: Route[] = [];
	for (const route of rest) {
		if (failedIds.has(route.id)) failed.push(route);
		else normal.push(route);
	}
	return winner ? [winner, ...normal, ...failed] : [...normal, ...failed];
}

type AttemptOutcome<T> = { ok: true; value: T } | { ok: false };
type AttemptHandle = { cancel: () => void };
type AttemptStarter<T> = (
	route: Route,
	finish: (outcome: AttemptOutcome<T>) => void,
) => AttemptHandle;

function normalizeStagger(v: unknown): number {
	return typeof v === "number" && Number.isFinite(v) && v >= 0
		? v
		: DEFAULT_STAGGER;
}

function normalizeTimeout(v: unknown): number {
	return typeof v === "number" && Number.isFinite(v) && v > 0
		? v
		: DEFAULT_TIMEOUT;
}

function raceRoutes<T>(
	routes: Route[],
	opts: RaceOptions,
	start: AttemptStarter<T>,
): Promise<RaceResult<T> | null> {
	const list = orderByMemory(
		routes,
		opts.memoryKey,
		opts.memoryTtl ?? DEFAULT_MEMORY_TTL,
	);
	if (list.length === 0) return Promise.resolve(null);
	const stagger = normalizeStagger(opts.stagger);
	const memoryKey = opts.memoryKey;

	return new Promise<RaceResult<T> | null>((resolve) => {
		const key =
			typeof memoryKey === "string" && memoryKey.length > 0
				? memoryKey
				: undefined;
		let settledAll = false;
		let next = 0;
		let active = 0;
		let staggerTimer: ReturnType<typeof setTimeout> | null = null;
		const cancelers = new Set<() => void>();

		const finishAll = (result: RaceResult<T> | null) => {
			if (settledAll) return;
			settledAll = true;
			if (staggerTimer !== null) {
				clearTimeout(staggerTimer);
				staggerTimer = null;
			}
			for (const cancel of [...cancelers]) {
				try {
					cancel();
				} catch {
					/* 取消失败不影响结果 */
				}
			}
			cancelers.clear();
			resolve(result);
		};

		const startNext = () => {
			if (settledAll) return;
			if (staggerTimer !== null) {
				clearTimeout(staggerTimer);
				staggerTimer = null;
			}
			if (next >= list.length) {
				if (active === 0) finishAll(null);
				return;
			}
			const route = list[next++];
			active++;
			let done = false;
			let handle: AttemptHandle | null = null;

			const cancel = () => {
				if (done) return;
				done = true;
				cancelers.delete(cancel);
				active--;
				try {
					handle?.cancel();
				} catch {
					/* ignore */
				}
			};

			const onOutcome = (outcome: AttemptOutcome<T>) => {
				if (done || settledAll) return;
				done = true;
				cancelers.delete(cancel);
				active--;
				if (outcome.ok) {
					if (key) recordSuccess(key, route.id);
					finishAll({ route, value: outcome.value });
					return;
				}
				if (key) recordFailure(key, route.id);
				if (next < list.length) startNext();
				else if (active === 0) finishAll(null);
			};

			cancelers.add(cancel);
			try {
				handle = start(route, onOutcome);
			} catch {
				onOutcome({ ok: false });
			}
			if (!done && !settledAll && next < list.length) {
				staggerTimer = setTimeout(() => {
					staggerTimer = null;
					startNext();
				}, stagger);
			}
		};

		startNext();
	});
}

/**
 * 图片竞速：new Image()，referrerPolicy='no-referrer'，load 视为成功。
 * 超时 / error 视为失败并立即开下一条；胜出地址为 route.url。永不抛错。
 */
export async function raceImage(
	routes: Route[],
	opts: RaceOptions = {},
): Promise<RaceResult<string> | null> {
	try {
		const timeoutMs = normalizeTimeout(opts.timeout);
		return await raceRoutes<string>(routes, opts, (route, finish) => {
			if (typeof Image !== "function") {
				finish({ ok: false });
				return { cancel() {} };
			}
			let img: HTMLImageElement;
			try {
				img = new Image();
			} catch {
				finish({ ok: false });
				return { cancel() {} };
			}
			let settled = false;
			let timer: ReturnType<typeof setTimeout> | null = null;
			const clearTimer = () => {
				if (timer !== null) {
					clearTimeout(timer);
					timer = null;
				}
			};
			const detach = () => {
				clearTimer();
				try {
					img.onload = null;
					img.onerror = null;
				} catch {
					/* ignore */
				}
			};
			const succeed = () => {
				if (settled) return;
				settled = true;
				detach();
				finish({ ok: true, value: route.url });
			};
			const fail = () => {
				if (settled) return;
				settled = true;
				detach();
				finish({ ok: false });
			};
			const abort = () => {
				if (settled) return;
				settled = true;
				detach();
				try {
					img.src = "";
				} catch {
					/* ignore */
				}
			};
			try {
				img.referrerPolicy = "no-referrer";
			} catch {
				/* 老环境可能只读 */
			}
			img.onload = succeed;
			img.onerror = fail;
			timer = setTimeout(() => {
				timer = null;
				if (settled) return;
				settled = true;
				detach();
				try {
					img.src = "";
				} catch {
					/* ignore */
				}
				finish({ ok: false });
			}, timeoutMs);
			try {
				img.src = route.url;
			} catch {
				fail();
			}
			return { cancel: abort };
		});
	} catch {
		return null;
	}
}

/**
 * JSON 竞速：fetch(credentials 'omit'、referrerPolicy 'no-referrer')，
 * 非 2xx、JSON 解析失败、validate 不通过都算失败并继续下一条。永不抛错。
 */
export async function raceJson<T>(
	routes: Route[],
	opts: RaceOptions & {
		validate?: (d: unknown) => boolean;
		init?: RequestInit;
	} = {},
): Promise<RaceResult<T> | null> {
	try {
		const timeoutMs = normalizeTimeout(opts.timeout);
		return await raceRoutes<T>(routes, opts, (route, finish) => {
			if (typeof fetch !== "function") {
				finish({ ok: false });
				return { cancel() {} };
			}
			const controller =
				typeof AbortController === "function" ? new AbortController() : null;
			let settled = false;
			let timer: ReturnType<typeof setTimeout> | null = null;
			const clearTimer = () => {
				if (timer !== null) {
					clearTimeout(timer);
					timer = null;
				}
			};
			const abort = () => {
				if (!controller) return;
				try {
					controller.abort();
				} catch {
					/* ignore */
				}
			};
			const succeed = (value: T) => {
				if (settled) return;
				settled = true;
				clearTimer();
				finish({ ok: true, value });
			};
			const fail = () => {
				if (settled) return;
				settled = true;
				clearTimer();
				finish({ ok: false });
			};

			timer = setTimeout(() => {
				timer = null;
				if (settled) return;
				settled = true;
				abort();
				finish({ ok: false });
			}, timeoutMs);

			const init: RequestInit = {
				...(opts.init ?? {}),
				credentials: "omit",
				referrerPolicy: "no-referrer",
			};
			if (controller) init.signal = controller.signal;

			let pending: Promise<Response>;
			try {
				pending = fetch(route.url, init);
			} catch {
				fail();
				return { cancel() {} };
			}

			Promise.resolve(pending).then(
				async (res) => {
					if (settled) return;
					if (!res || !res.ok) {
						fail();
						return;
					}
					let data: unknown;
					try {
						data = await res.json();
					} catch {
						fail();
						return;
					}
					if (settled) return;
					if (opts.validate) {
						let ok = false;
						try {
							ok = Boolean(opts.validate(data));
						} catch {
							ok = false;
						}
						if (!ok) {
							fail();
							return;
						}
					}
					succeed(data as T);
				},
				() => {
					fail();
				},
			);

			return {
				cancel() {
					if (settled) return;
					settled = true;
					clearTimer();
					abort();
				},
			};
		});
	} catch {
		return null;
	}
}
