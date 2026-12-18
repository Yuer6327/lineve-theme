import { visit } from "unist-util-visit";

// 给 markdown 图片加上 lazy + 曲线加载占位，避免等客户端脚本再包一层造成跳动。
export function rehypeLazyImages() {
	return (tree) => {
		const targets = [];
		visit(tree, { tagName: "img" }, (node, index, parent) => {
			if (!parent || typeof index !== "number") return;
			const parentClass = String(parent.properties?.class ?? "");
			if (parentClass.includes("curve-loader-host")) return;
			targets.push({ node, index, parent });
		});

		const byParent = new Map();
		for (const t of targets) {
			if (!byParent.has(t.parent)) byParent.set(t.parent, []);
			byParent.get(t.parent).push(t);
		}
		for (const group of byParent.values()) {
			group.sort((a, b) => b.index - a.index);
			for (const { node, index, parent } of group) {
				node.properties = node.properties || {};
				if (!node.properties.loading) node.properties.loading = "lazy";
				if (!node.properties.decoding) node.properties.decoding = "async";
				// 处理器不能含 &：正文 HTML 会经过多层序列化（普通渲染 / slots.render+innerHTML），
				// "&" 在部分路径会被二次转义成 "&amp;#x26;"，内联 JS 随即语法失效，is-loaded
				// 永远加不上、图片因 opacity:0 永久隐形。img 必有 parentElement（本插件包的
				// span.curve-loader-host），无需判空；无实体的写法在所有路径下安全。
				node.properties.onload =
					"this.parentElement.classList.add('is-loaded')";
				node.properties.onerror =
					"this.parentElement.classList.add('is-loaded')";
				parent.children[index] = {
					type: "element",
					tagName: "span",
					properties: { class: "curve-loader-host" },
					children: [
						node,
						{
							type: "element",
							tagName: "span",
							properties: {
								class: "curve-loader",
								"data-curve-loader": "",
								"aria-hidden": "true",
							},
							children: [],
						},
					],
				};
			}
		}
	};
}
