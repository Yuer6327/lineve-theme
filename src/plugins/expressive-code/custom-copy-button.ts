import { definePlugin, type ExpressiveCodePlugin } from "@expressive-code/core";
import type { Element } from "hast";

export function pluginCustomCopyButton(): ExpressiveCodePlugin {
	return definePlugin({
		name: "Custom Copy Button",
		hooks: {
			postprocessRenderedBlock: (context) => {
				function traverse(node: Element) {
					if (node.type === "element" && node.tagName === "pre") {
						processCodeBlock(node);
						return;
					}
					if (node.children) {
						for (const child of node.children) {
							if (child.type === "element") traverse(child);
						}
					}
				}

				function processCodeBlock(node: Element) {
					// 只换标记与外观：按钮仍是 .copy-btn，复制逻辑由 Markdown.astro 的
					// document 级事件委托处理，点击后加 .success 一秒。
					const copyButton = {
						type: "element" as const,
						tagName: "button",
						properties: {
							className: ["copy-btn"],
							type: "button",
							"aria-label": "复制代码",
						},
						children: [
							{
								type: "element" as const,
								tagName: "span",
								properties: {
									className: ["copy-label"],
									"aria-hidden": "true",
								},
								children: [{ type: "text" as const, value: "复制" }],
							},
							{
								type: "element" as const,
								tagName: "span",
								properties: {
									className: ["copy-done"],
									"aria-hidden": "true",
								},
								children: [{ type: "text" as const, value: "已复制" }],
							},
						],
					} as Element;

					if (!node.children) {
						node.children = [];
					}
					node.children.push(copyButton);
				}

				traverse(context.renderData.blockAst);
			},
		},
	});
}
