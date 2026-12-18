import { visit } from "unist-util-visit";

// 把 markdown 图片 `![说明文字](图片)` 转成 <figure> + <figcaption>，
// 让说明文字以灰色斜体小字显示在图片下方（Obsidian 风格）。
//
// 通用规则：只要图片带非空 alt 就生成图注，无论它是否独立成段——
// - 图片独立成段：段落直接变成 <figure>
// - 图片后紧跟正文（同一段落）：把段落拆成 <figure> + 剩余正文段落
// 这样 <figure> 始终是 <p> 的兄弟节点，不会出现 <p><figure> 的非法嵌套。
export function rehypeImageCaption() {
	return (tree) => {
		const targets = [];

		// 第一遍先收集所有「含带 alt 图片的段落」，避免遍历过程中改树导致漏处理
		visit(tree, { tagName: "p" }, (p, index, parent) => {
			if (!parent || typeof index !== "number") return;
			if (hasCaptionImage(p)) targets.push({ parent, index, p });
		});

		// 第二遍按父节点分组、同组内按下标倒序替换，splice 就不会影响后面待处理的下标
		const byParent = new Map();
		for (const t of targets) {
			if (!byParent.has(t.parent)) byParent.set(t.parent, []);
			byParent.get(t.parent).push(t);
		}
		for (const group of byParent.values()) {
			group.sort((a, b) => b.index - a.index);
			for (const { parent, index, p } of group) {
				parent.children.splice(index, 1, ...splitParagraph(p));
			}
		}
	};
}

function hasCaptionImage(p) {
	return p.children.some(
		(n) =>
			n.type === "element" &&
			n.tagName === "img" &&
			String(n.properties?.alt ?? "").trim() !== "",
	);
}

// 把段落拆成 [普通段落?, figure, 普通段落?, figure, ...]：
// 每遇到一张带 alt 的图片就生成一个 figure，其余节点归入相邻的普通段落
function splitParagraph(p) {
	const result = [];
	let pending = [];

	const flush = () => {
		const trimmed = trimBlankTextEdges(pending);
		pending = [];
		if (trimmed.length === 0) return;
		result.push({
			type: "element",
			tagName: "p",
			properties: {},
			children: trimmed,
		});
	};

	for (const node of p.children) {
		const isCaptionImg =
			node.type === "element" &&
			node.tagName === "img" &&
			String(node.properties?.alt ?? "").trim() !== "";
		if (isCaptionImg) {
			flush();
			result.push({
				type: "element",
				tagName: "figure",
				properties: { class: "markdown-image-figure" },
				children: [
					node,
					{
						type: "element",
						tagName: "figcaption",
						properties: {},
						children: [{ type: "text", value: String(node.properties.alt) }],
					},
				],
			});
		} else {
			pending.push(node);
		}
	}
	flush();

	return result;
}

// 去掉段落片段开头/结尾的纯空白文本节点，避免拆出空段落
function trimBlankTextEdges(nodes) {
	const out = nodes.slice();
	while (out.length && isBlankText(out[0])) out.shift();
	while (out.length && isBlankText(out[out.length - 1])) out.pop();
	return out;
}

function isBlankText(n) {
	return n.type === "text" && n.value.trim() === "";
}
