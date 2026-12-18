import type { AUTO_MODE, DARK_MODE, LIGHT_MODE } from "@constants/constants";

export type SiteConfig = {
	title: string;
	subtitle: string;
	/** 页头标识下的副题（左上角「无限折腾」） */
	tagline: string;
	/** 首页开场句：前半句墨色，后半句带 1px 主色下划线 */
	homeOpening: {
		lead: string;
		accent: string;
	};
	/** 首页开场句右侧的装饰性英文标签（可置空） */
	homeEdition: string;

	lang:
		| "en"
		| "zh_CN"
		| "ja"
		| "ko"
		| "es"
		| "th"
		| "vi"
		| "tr"
		| "id";

	themeColor: {
		hue: number;
		fixed: boolean;
	};
	banner: {
		enable: boolean;
		src: string;
		position?: "top" | "center" | "bottom";
		credit: {
			enable: boolean;
			text: string;
			url?: string;
		};
	};
	toc: {
		enable: boolean;
		depth: 1 | 2 | 3;
	};

	favicon: Favicon[];
};

export type Favicon = {
	src: string;
	theme?: "light" | "dark";
	sizes?: string;
};

export enum LinkPreset {
	Home = 0,
	Archive = 1,
	About = 2,
}

export type NavBarLink = {
	name: string;
	url: string;
	external?: boolean;
	/** 子链接：存在时渲染为折叠/下拉菜单（如 Project） */
	children?: NavBarLink[];
};

export type NavBarConfig = {
	links: (NavBarLink | LinkPreset)[];
};

export type ProfileConfig = {
	avatar?: string;
	name: string;
	bio?: string;
	links: {
		name: string;
		url: string;
		icon: string;
	}[];
};

export type LicenseConfig = {
	enable: boolean;
	name: string;
	url: string;
};

export type LIGHT_DARK_MODE =
	| typeof LIGHT_MODE
	| typeof DARK_MODE
	| typeof AUTO_MODE;

export type CommentConfig = {
	twikoo?: TwikooConfig;
};

/**
 * 评论质量门禁（Jev）
 * enable 为 false 时前端不挂排序回调、拦截器整体跳过（一键回滚）。
 */
export type QualityGuardConfig = {
	enable: boolean;
	/** 说明：判定端点为 /api/comment-guard，无需配置 */
};

type TwikooConfig = {
	envId: string;
	/** 同域代理路径，评论请求会先经过它（默认 /api/twikoo） */
	envPath?: string;
	region?: string;
	lang?: string;
	qualityGuard?: QualityGuardConfig;
};

export type BlogPostData = {
	body: string;
	title: string;
	published: Date;
	description: string;
	tags: string[];
	draft?: boolean;
	image?: string;
	category?: string;
	prevTitle?: string;
	prevSlug?: string;
	nextTitle?: string;
	nextSlug?: string;
};

export type ExpressiveCodeConfig = {
	/** 基础主题（浅色模式下使用） */
	theme: string;
	/** 深色模式主题；站点通过 html.dark 切换，见 astro.config.mjs 的 themeCssSelector */
	darkTheme: string;
};

export type WeatherConfig = {
	/**
	 * 页面加载时是否自动定位天气（按 IP，或浏览器已授权的精确定位）。
	 * false 时直接显示设置面板（手动搜索城市 / 点击「精确定位」）；
	 * 缓存的精确位置（precise cache）仍然优先使用。
	 */
	autoLocate: boolean;
};
