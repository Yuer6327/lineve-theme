import rss from "@astrojs/rss";
import { getSortedPosts } from "@utils/content-utils";
import { buildFeedItems } from "@utils/rss-content";
import type { APIContext } from "astro";
import { siteConfig } from "@/config";

export async function GET(context: APIContext): Promise<Response> {
	const blog = await getSortedPosts();

	return rss({
		title: siteConfig.title,
		description: siteConfig.subtitle || "No description",
		site: context.site ?? "https://example.com",
		items: buildFeedItems(blog, context.site),
		customData: `<language>${siteConfig.lang}</language>`,
	});
}
