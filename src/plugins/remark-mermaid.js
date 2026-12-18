import { visit } from "unist-util-visit";

/**
 * Remark plugin to detect and transform Mermaid code blocks.
 * Converts ```mermaid code blocks to div elements that can be rendered by the client-side script.
 */
export function remarkMermaid() {
	return (tree) => {
		visit(tree, "code", (node) => {
			if (node.lang === "mermaid") {
				// Store the mermaid code as the text content
				node.data = {
					hName: "div",
					hProperties: {
						className: ["mermaid"],
					},
					// Keep the original value as text content
					hChildren: [
						{
							type: "text",
							value: node.value,
						},
					],
				};
			}
		});
	};
}
