import type { CollectionEntry } from "astro:content";
import { getEntrySlug } from "@utils/content-utils";
import { url } from "@utils/url-utils";
import MarkdownIt from "markdown-it";
import sanitizeHtml from "sanitize-html";

const parser = new MarkdownIt();

function stripInvalidXmlChars(str: string): string {
	return str.replace(
		// biome-ignore lint/suspicious/noControlCharactersInRegex: https://www.w3.org/TR/xml/#charsets
		/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\uFDD0-\uFDEF\uFFFE\uFFFF]/g,
		"",
	);
}

/**
 * 将 Markdown 内容中的相对图片路径转换为完整 URL
 */
function convertRelativeImagesToAbsolute(
	markdown: string,
	postSlug: string,
): string {
	// 匹配 Markdown 图片语法：![alt](src)
	return markdown.replace(
		/(!\[.*?\]\()([^)]+)(\))/g,
		(match, prefix, src, suffix) => {
			if (src.startsWith("http://") || src.startsWith("https://")) {
				return match; // 外部链接保持不变
			}
			if (src.startsWith("/")) {
				// 绝对路径：直接加域名
				return `${prefix}${url(src)}${suffix}`;
			}
			// 相对路径：移除 ./ 或 ../ 前缀
			const cleanSrc = src.replace(/^(\.\/|\.\.\/)+/, "");
			// 如果路径包含 assets/，说明是全局图片目录
			if (cleanSrc.includes("assets/")) {
				return `${prefix}${url("/" + cleanSrc)}${suffix}`;
			}
			// 否则是文章同级目录的图片
			return `${prefix}${url(`/posts/${postSlug}/${cleanSrc}`)}${suffix}`;
		},
	);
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
export function buildFeedItems(posts: CollectionEntry<"posts">[]): FeedItem[] {
	return posts.map((post) => {
		const content =
			typeof post.body === "string" ? post.body : String(post.body || "");
		const cleanedContent = stripInvalidXmlChars(content);
		// 受限文章：RSS 阅读器无法携带会话/密码，正文统一替换为提示
		const bodyNotice = post.data.password?.trim()
			? "<p>本文受密码保护，请前往站点查看。</p>"
			: post.data.access
				? "<p>本文需登录后在站点查看。</p>"
				: "";

		// 转换相对图片路径为完整 URL
		const contentWithAbsoluteImages = convertRelativeImagesToAbsolute(
			cleanedContent,
			getEntrySlug(post),
		);

		// 构建封面图片 HTML
		let featuredImageHtml = "";
		if (post.data.image && !bodyNotice) {
			const imageUrl = post.data.image.startsWith("/")
				? post.data.image
				: `/assets/images/${post.data.image}`;
			featuredImageHtml = `<p><img src="${imageUrl}" alt="${post.data.title}" /></p>`;
		}

		const renderedContent = parser.render(contentWithAbsoluteImages);
		const finalContent = featuredImageHtml + renderedContent;

		return {
			title: post.data.title,
			pubDate: post.data.published,
			description: post.data.description || "",
			link: url(`/posts/${getEntrySlug(post)}/`),
			content: bodyNotice
				? bodyNotice
				: sanitizeHtml(finalContent, {
						allowedTags: sanitizeHtml.defaults.allowedTags.concat(["img"]),
					}),
		};
	});
}
