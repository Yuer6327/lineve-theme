/**
 * Normalize body heading levels so the document's shallowest heading is always H2.
 *
 * Articles on this site often start their body sections with `#`, which would otherwise
 * produce multiple `<h1>` elements next to the page title. This plugin finds the minimum
 * heading depth `m` in each Markdown document and shifts every heading by `2 - m` levels
 * (clamped at H6). It must run before `remark-sectionize` so section grouping follows the
 * normalized depths. Heading text is untouched, so `rehype-slug` generates the same IDs.
 *
 * @returns {import('unified').Transformer<import('mdast').Root, import('mdast').Root>}
 */
export function remarkNormalizeHeadings() {
	return (tree) => {
		let minDepth = Number.POSITIVE_INFINITY;

		const scan = (node) => {
			if (!node || typeof node !== "object") return;
			if (node.type === "heading" && typeof node.depth === "number") {
				minDepth = Math.min(minDepth, node.depth);
			}
			if (Array.isArray(node.children)) {
				for (const child of node.children) scan(child);
			}
		};
		scan(tree);

		if (!Number.isFinite(minDepth)) return;

		const shift = 2 - minDepth;
		if (shift === 0) return;

		const apply = (node) => {
			if (!node || typeof node !== "object") return;
			if (node.type === "heading" && typeof node.depth === "number") {
				node.depth = Math.min(6, node.depth + shift);
			}
			if (Array.isArray(node.children)) {
				for (const child of node.children) apply(child);
			}
		};
		apply(tree);
	};
}
