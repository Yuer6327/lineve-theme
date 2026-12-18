import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const postsCollection = defineCollection({
	loader: glob({ pattern: "**/*.{md,mdx}", base: "src/content/posts" }),
	schema: z.object({
		title: z.string(),
		published: z.date(),
		updated: z.date().optional(),
		draft: z.boolean().optional().default(false),
		pinned: z.boolean().optional().default(false),
		description: z.string().optional().default(""),
		image: z.string().optional().default(""),
		tags: z.array(z.string()).optional().default([]),
		category: z.string().optional().nullable().default(""),
		lang: z.string().optional().default(""),
		aiRating: z.number().min(0).max(4).optional().default(0),
		password: z.string().optional(),
		// 访问控制："login" 仅登录用户可看（列表可见，点开要求登录）；
		// 用户名/邮箱数组 = 仅指定用户可看（所有列表/RSS/搜索不出现，有权用户客户端回填）
		access: z
			.union([z.literal("login"), z.array(z.string()).min(1)])
			.optional(),
		assets: z.array(z.string()).optional().default([]).catch([]),

		/* For internal use */
		prevTitle: z.string().default(""),
		prevSlug: z.string().default(""),
		nextTitle: z.string().default(""),
		nextSlug: z.string().default(""),
	}),
});

const specCollection = defineCollection({
	loader: glob({ pattern: "**/*.md", base: "src/content/spec" }),
	schema: z.object({}),
});

export const collections = {
	posts: postsCollection,
	spec: specCollection,
};
