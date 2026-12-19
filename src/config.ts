import type {
	CommentConfig,
	ExpressiveCodeConfig,
	LicenseConfig,
	NavBarConfig,
	ProfileConfig,
	SiteConfig,
	WeatherConfig,
} from "./types/config";
import { LinkPreset } from "./types/config";

// 站点配置：以下 "Your ..." 占位请按需替换为自己的信息。所有个人取值都由你自行填写。
export const siteConfig: SiteConfig = {
	title: "Your Blog",
	subtitle: "你的副标题：一句话介绍这个站点",
	tagline: "记录与思考",
	// 已停用：当前首页不再渲染开场白与英文装饰字（保留字段仅为类型兼容，修改不会生效）。
	homeOpening: {
		lead: "把想法，",
		accent: "慢慢写下来。",
	},
	homeEdition: "WRITING & MAKING",
	lang: "zh_CN",
	themeColor: {
		hue: 172,
		fixed: true, // true 时隐藏访客的主题色取色器
	},
	banner: {
		enable: true,
		src: "/banner/placeholder-banner.png", // 以 / 开头时相对 public 目录；否则相对 src 目录
		position: "center",
		credit: {
			enable: false,
			text: "",
			url: "",
		},
	},
	toc: {
		enable: true,
		depth: 2,
	},
	favicon: [
		{
			src: "/favicon.ico",
		},
	],
};

export const navBarConfig: NavBarConfig = {
	links: [
		LinkPreset.Home,
		LinkPreset.Archive,
		// 需要「友链」页时取消下一行注释，并在 src/config/links.ts 填自己的友链。
		{ name: "友链", url: "/links/", external: false },
		// 需要「项目」页时取消下一行注释，并在 src/config/projects.ts 填自己的项目。
		{ name: "项目", url: "/projects/", external: false },
		LinkPreset.About,
	],
};

export const profileConfig: ProfileConfig = {
	avatar: "/assets/images/avatar-placeholder.png",
	name: "Your Name",
	bio: "一句话简介",
	links: [
		{
			name: "GitHub",
			icon: "fa6-brands:github",
			url: "https://github.com/your-name",
		},
		// 图标代码可在 https://icones.js.org/ 查询；若用其它图标集需先安装对应依赖。
	],
};

export const licenseConfig: LicenseConfig = {
	enable: false,
	name: "CC BY-NC-SA 4.0",
	url: "https://creativecommons.org/licenses/by-nc-sa/4.0/",
};

export const expressiveCodeConfig: ExpressiveCodeConfig = {
	theme: "min-dark",
	darkTheme: "github-dark-dimmed",
};

// 天气小组件：默认不自动定位（页面加载不请求 IP 定位服务），
// 访客可在侧栏「设置」中手动搜索城市，或点击「精确定位」使用浏览器 GPS。
export const weatherConfig: WeatherConfig = {
	autoLocate: false,
};

// 评论默认关闭。接入自己的 Twikoo 后端后，把下面改成：
// twikoo: { envId: "/api/twikoo" }
export const commentConfig: CommentConfig = {};
