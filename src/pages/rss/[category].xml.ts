import rss from "@astrojs/rss";
import I18nKey from "@i18n/i18nKey";
import { i18n } from "@i18n/translation";
import { getCategoryList, getSortedPosts } from "@utils/content-utils";
import { buildFeedItems } from "@utils/rss-content";
import type { APIContext } from "astro";
import { siteConfig } from "@/config";

export async function getStaticPaths() {
	const categories = await getCategoryList();

	return categories.map((category) => ({
		params: { category: category.name },
		props: { categoryName: category.name },
	}));
}

export async function GET(context: APIContext) {
	const { categoryName } = context.props;
	const uncategorized = i18n(I18nKey.uncategorized);
	const posts = await getSortedPosts();

	const filtered = posts.filter((post) => {
		const postCategory = (post.data.category || "").trim();
		const isUncategorized =
			categoryName === uncategorized && postCategory === "";
		return postCategory === categoryName || isUncategorized;
	});

	return rss({
		title: `${categoryName} - ${siteConfig.title}`,
		description: siteConfig.subtitle || "No description",
		site: context.site ?? "https://fuwari.vercel.app",
		items: buildFeedItems(filtered, context.site),
		customData: `<language>${siteConfig.lang}</language>`,
	});
}
