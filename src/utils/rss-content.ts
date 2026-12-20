import type { CollectionEntry } from "astro:content";
import { getEntrySlug } from "@utils/content-utils";
import { url } from "@utils/url-utils";
import MarkdownIt from "markdown-it";
import sanitizeHtml from "sanitize-html";

const parser = new MarkdownIt();

/** site 与 import.meta.env.SITE 都拿不到时的占位回落源（与 RSS 端点里的占位一致） */
const FALLBACK_SITE = "https://fuwari.vercel.app";

function stripInvalidXmlChars(str: string): string {
	return str.replace(
		// biome-ignore lint/suspicious/noControlCharactersInRegex: https://www.w3.org/TR/xml/#charsets
		/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\uFDD0-\uFDEF\uFFFE\uFFFF]/g,
		"",
	);
}

/**
 * 把正文里写的图片路径解析成站点上的绝对 URL。
 *
 * 正文图片按仓库路径书写（`../../../public/assets/images/x.webp` 或
 * `public/assets/images/x.webp`）。`public/` 是 Astro 的静态目录，构建后内容挂在
 * 站点根（`/assets/images/x.webp`），线上并没有 `/public/...` 这一层——原样拼域名
 * 会 404（RSS 里图片裂开的原因）。RSS 阅读器也不会替相对地址补域名，
 * 所以这里统一输出 `origin + 可访问路径`。
 */
export function resolveImageUrl(
	src: string,
	postSlug: string,
	origin: string,
): string {
	const raw = src.trim();
	if (!raw) return raw;
	// 外链、data:、协议相对地址原样保留
	if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith("//")) return raw;

	let path: string;
	if (raw.startsWith("/")) {
		path = raw;
	} else {
		// 相对路径：去掉 ./ 与 ../ 前缀（相对 src/content/posts/ 往上走到仓库根）
		const cleanSrc = raw.replace(/^(\.\/|\.\.\/)+/, "");
		// 含 assets/ 的是全局图片目录 public/assets/...，否则按文章同级目录处理
		path = cleanSrc.includes("assets/")
			? `/${cleanSrc}`
			: `/posts/${postSlug}/${cleanSrc}`;
	}
	// public/ 不是可访问路径：剥掉它才是构建产物里的真实位置
	path = path.replace(/^\/public\//, "/");
	return new URL(path, origin).href;
}

/**
 * 正文里的相对链接（`../demo/`、`../../projects/`、`/board/`）补成绝对 URL。
 * 口径与浏览器在文章页解析一致：相对文章地址 `origin/posts/<slug>/` 解析。
 */
export function resolveLinkUrl(href: string, postUrl: string): string {
	const raw = href.trim();
	if (!raw) return raw;
	try {
		return new URL(raw, postUrl).href;
	} catch {
		return raw;
	}
}

export type FeedItem = {
	title: string;
	pubDate: Date;
	description: string;
	link: string;
	content: string;
};

/**
 * 将文章集合构建为 RSS 条目
 * 受限文章（密码/access）保留条目（标题与摘要照常），正文统一换成「需到站点查看」提示
 */
export function buildFeedItems(
	posts: CollectionEntry<"posts">[],
	site?: URL | string,
): FeedItem[] {
	const origin = new URL(site ?? import.meta.env.SITE ?? FALLBACK_SITE).origin;

	return posts.map((post) => {
		const slug = getEntrySlug(post);
		const content =
			typeof post.body === "string" ? post.body : String(post.body || "");
		const cleanedContent = stripInvalidXmlChars(content);
		// 受限文章：RSS 阅读器无法携带会话/密码，正文统一替换为提示
		const bodyNotice = post.data.password?.trim()
			? "<p>本文受密码保护，请前往站点查看。</p>"
			: post.data.access
				? "<p>本文需登录后在站点查看。</p>"
				: "";

		const postUrl = new URL(url(`/posts/${slug}/`), origin).href;

		// 构建封面图片 HTML（绝对地址）
		let featuredImageHtml = "";
		if (post.data.image && !bodyNotice) {
			const imagePath = post.data.image.startsWith("/")
				? post.data.image
				: `/assets/images/${post.data.image}`;
			featuredImageHtml = `<p><img src="${resolveImageUrl(imagePath, slug, origin)}" alt="${post.data.title}" /></p>`;
		}

		const finalContent = featuredImageHtml + parser.render(cleanedContent);

		return {
			title: post.data.title,
			pubDate: post.data.published,
			description: post.data.description || "",
			link: url(`/posts/${slug}/`),
			content: bodyNotice
				? bodyNotice
				: sanitizeHtml(finalContent, {
						allowedTags: sanitizeHtml.defaults.allowedTags.concat(["img"]),
						// 渲染后的 HTML 里统一把 img src / a href 补成绝对地址：
						// 覆盖 Markdown 图片、HTML <img>、引用式图片与正文链接；
						// 代码块里的内容是转义文本，不会被误伤。
						transformTags: {
							img: (tagName, attribs) => ({
								tagName,
								attribs: attribs.src
									? {
											...attribs,
											src: resolveImageUrl(attribs.src, slug, origin),
										}
									: attribs,
							}),
							a: (tagName, attribs) => ({
								tagName,
								attribs: attribs.href
									? {
											...attribs,
											href: resolveLinkUrl(attribs.href, postUrl),
										}
									: attribs,
							}),
						},
					}),
		};
	});
}
