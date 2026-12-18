/**
 * 探测本篇文章是否包含数学公式（remark-math 生成的 inlineMath / math 节点）。
 *
 * 为什么需要：KaTeX 的样式表（katex.css，50.7KB raw / 10.5KB gz、含 20 个 @font-face）
 * 此前在 Layout.astro 里被无条件 import，于是全站 45 个页面都要下载它，
 * 而实测只有 2 个页面真正渲染公式（posts/demo、posts/上海高中生物）。
 *
 * 通过写入 frontmatter.hasMath，让文章模板按需输出 katex.css 的 <link>。
 * 纯构建期判定，没有运行时探测，也不会造成样式闪烁。
 *
 * 注意：必须在 remarkMath 之后注册（流水线里已满足），否则节点还没被解析出来。
 */
export function remarkDetectMath() {
	return (tree, { data }) => {
		let hasMath = false;

		const walk = (node) => {
			if (!node || hasMath) return;
			if (node.type === "inlineMath" || node.type === "math") {
				hasMath = true;
				return;
			}
			// 只递归有 children 的节点（mdast 通用结构）
			if (Array.isArray(node.children)) {
				for (const child of node.children) {
					walk(child);
					if (hasMath) return;
				}
			}
		};

		walk(tree);
		data.astro.frontmatter.hasMath = hasMath;
	};
}
