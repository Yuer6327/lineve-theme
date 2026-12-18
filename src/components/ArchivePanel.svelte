<script lang="ts">
import { onMount } from "svelte";

import { getPostUrlBySlug } from "../utils/url-utils";

export let tags: string[] = [];
export let categories: string[] = [];
export let sortedPosts: Post[] = [];

const params = new URLSearchParams(window.location.search);
tags = params.has("tag") ? params.getAll("tag") : [];
categories = params.has("category") ? params.getAll("category") : [];
const uncategorized = params.get("uncategorized");

interface Post {
	slug: string;
	title: string;
	tags: string[];
	category?: string;
	published: Date;
}

interface Group {
	year: number;
	posts: Post[];
}

let groups: Group[] = [];
let mounted = false;
let filteredCount = 0;

function formatMonth(date: Date) {
	const month = (date.getMonth() + 1).toString().padStart(2, "0");
	return `${date.getFullYear()}.${month}`;
}

function isoDate(date: Date) {
	return date.toISOString().slice(0, 10);
}

// 页内只显示当前筛选，不再横排全部分类 / 标签（侧栏负责完整入口）。
// 旧筛选逻辑允许多类参数并存，这里把所有实际出现的维度都列出来。
let filterLabel = "";
let filterValue = "";
{
	const labels: string[] = [];
	const parts: string[] = [];
	if (tags.length > 0) {
		labels.push("标签");
		parts.push(...tags.map((tag) => `#${tag}`));
	}
	if (categories.length > 0) {
		labels.push("分类");
		parts.push(...categories);
	}
	if (uncategorized) {
		labels.push("未分类");
	}
	filterLabel = labels.join(" · ");
	filterValue = parts.join(" · ");
}

onMount(async () => {
	let filteredPosts: Post[] = sortedPosts;

	if (tags.length > 0) {
		filteredPosts = filteredPosts.filter(
			(post) =>
				Array.isArray(post.tags) &&
				post.tags.some((tag) => tags.includes(tag)),
		);
	}

	if (categories.length > 0) {
		filteredPosts = filteredPosts.filter(
			(post) => post.category && categories.includes(post.category),
		);
	}

	if (uncategorized) {
		filteredPosts = filteredPosts.filter((post) => !post.category);
	}

	const grouped = filteredPosts.reduce(
		(acc, post) => {
			const year = post.published.getFullYear();
			if (!acc[year]) {
				acc[year] = [];
			}
			acc[year].push(post);
			return acc;
		},
		{} as Record<number, Post[]>,
	);

	const groupedPostsArray = Object.keys(grouped).map((yearStr) => ({
		year: Number.parseInt(yearStr, 10),
		posts: grouped[Number.parseInt(yearStr, 10)],
	}));

	groupedPostsArray.sort((a, b) => b.year - a.year);

	filteredCount = filteredPosts.length;
	groups = groupedPostsArray;
	mounted = true;
});
</script>

<div class="archive">
	{#if mounted && filterLabel}
		<div class="archive-summary">
			<span class="archive-summary-label">{filterLabel}</span>
			{#if filterValue}
				<span class="archive-summary-value">{filterValue}</span>
			{/if}
			<span class="archive-summary-count">{filteredCount} 篇</span>
			<a class="archive-summary-clear" href="/archive/">看全部 →</a>
		</div>
	{/if}

	{#if groups.length === 0}
		<p class="archive-empty">这里还没有记录。</p>
	{:else}
		{#each groups as group}
			<section class="archive-year">
				<p class="archive-year-label">{group.posts.length} 篇</p>
				<h2 class="archive-year-title">{group.year}</h2>
				<div class="archive-list">
					{#each group.posts as post}
						<a
							class="archive-row"
							href={getPostUrlBySlug(post.slug)}
							aria-label={post.title}
						>
							<time class="archive-date" datetime={isoDate(post.published)}
								>{formatMonth(post.published)}</time
							>
							<span class="archive-title">{post.title}</span>
							<span class="archive-arrow" aria-hidden="true">↗</span>
						</a>
					{/each}
				</div>
			</section>
		{/each}
	{/if}
</div>
