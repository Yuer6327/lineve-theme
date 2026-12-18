import { visit } from "unist-util-visit";

/**
 * Rehype plugin to add data attributes to Mermaid diagram elements.
 */
export function rehypeMermaid() {
	return (tree) => {
		visit(tree, "element", (node) => {
			if (
				node.tagName === "div" &&
				node.properties?.className?.includes("mermaid")
			) {
				node.properties["data-mermaid"] = true;
			}
		});
	};
}
