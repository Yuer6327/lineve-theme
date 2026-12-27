import type { AstroIntegration } from "@swup/astro";

declare global {
	interface Window {
		// type from '@swup/astro' is incorrect
		swup: AstroIntegration;
		pagefind: {
			search: (query: string) => Promise<{
				results: Array<{
					data: () => Promise<SearchResult>;
				}>;
			}>;
		};
		ReadLaterStore?: {
			getList: () => Array<{
				slug: string;
				title: string;
				url: string;
				addedAt: number;
			}>;
			saveList: (
				list: Array<{
					slug: string;
					title: string;
					url: string;
					addedAt: number;
				}>,
			) => void;
			has: (slug: string) => boolean;
			add: (item: {
				slug: string;
				title: string;
				url: string;
				addedAt: number;
			}) => void;
			remove: (slug: string) => void;
			renderButton: () => void;
			renderSidebar: () => void;
			pulseReadLaterCard: () => void;
		};
		/** 受限文章解密注入完成后重建 PhotoSwipe（定义于 Layout.astro） */
		__refreshPostLightbox?: () => void;
		/** 揭示脚本早于 Layout 模块执行时的待办标记 */
		__postLightboxRefreshPending?: boolean;
		/** 受限文章某一层解锁后回调封面门禁（定义于 Layout.astro） */
		__unlockPostCover?: (kind: "access" | "password") => void;
		/** 受限文章各层门禁已通过的记录（pathname → 已通过的层；定义于 AccessGate / PasswordProtect） */
		__postUnlockState?: Record<
			string,
			{ access?: boolean; password?: boolean }
		>;
		/** 受限文章门禁解锁后，按状态注入并初始化评论区/反应区（定义于 Layout.astro） */
		__applyPostUnlock?: (kind: "access" | "password") => void;
		/** 统一登录身份单飞缓存（定义于 AccountPanel.astro；Issues 页复用） */
		__getIdentity?: () => Promise<{
			loggedIn?: boolean;
			username?: string;
			email?: string;
			avatar?: string;
			frame?: "none" | "square" | "round";
		}>;
		/** Issues 页内部路由（详情 ↔ 列表，popstate 复用） */
		__issuesRoute?: () => void;
		__issuesHooksInstalled?: boolean;
		__issuesPopstateInstalled?: boolean;
		/** KaTeX 懒处理观察器（定义于 Layout.astro；换页时先断开旧实例） */
		__katexObserver?: IntersectionObserver;
		/** Twikoo SDK 懒加载完成（定义于 Layout.astro） */
		__twikooLoaded?: boolean;
		twikoo?: {
			init: (options: {
				envId: string;
				el: string;
				path: string;
				onCommentLoaded?: () => void;
			}) => void;
		};
		/** Swup 一次性初始化标记（定义于 Layout.astro） */
		__swupHooksRegistered?: boolean;
		__swupReady?: boolean;
		__swupWaitTimer?: ReturnType<typeof setTimeout>;
		/** PhotoSwipe 钩子一次性注册标记（定义于 Layout.astro） */
		__photoSwipeSetupDone?: boolean;
	}
}

interface SearchResult {
	url: string;
	meta: {
		title: string;
	};
	excerpt: string;
	content?: string;
	word_count?: number;
	filters?: Record<string, unknown>;
	anchors?: Array<{
		element: string;
		id: string;
		text: string;
		location: number;
	}>;
	weighted_locations?: Array<{
		weight: number;
		balanced_score: number;
		location: number;
	}>;
	locations?: number[];
	raw_content?: string;
	raw_url?: string;
	sub_results?: SearchResult[];
}
