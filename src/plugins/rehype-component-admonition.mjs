/// <reference types="mdast" />
import { h } from "hastscript";

// GitHub 中文文档的提示块叫法；作者写了自定义标题时仍原样使用。
const DEFAULT_ADMONITION_LABELS = {
	note: "备注",
	tip: "提示",
	important: "重要",
	warning: "警告",
	caution: "谨慎",
};

/**
 * Creates an admonition component.
 *
 * @param {Object} properties - The properties of the component.
 * @param {string} [properties.title] - An optional title.
 * @param {('tip'|'note'|'important'|'caution'|'warning')} type - The admonition type.
 * @param {import('mdast').RootContent[]} children - The children elements of the component.
 * @returns {import('mdast').Parent} The created admonition component.
 */
export function AdmonitionComponent(properties, children, type) {
	if (!Array.isArray(children) || children.length === 0)
		return h(
			"div",
			{ class: "hidden" },
			'Invalid admonition directive. (Admonition directives must be of block type ":::note{name="name"} <content> :::")',
		);

	let label = null;
	if (properties?.["has-directive-label"]) {
		label = children[0]; // The first child is the label
		// biome-ignore lint/style/noParameterAssign: <check later>
		children = children.slice(1);
		label.tagName = "div"; // Change the tag <p> to <div>
	}

	return h("blockquote", { class: `admonition bdm-${type}` }, [
		h(
			"span",
			{ class: "bdm-title" },
			label ? label : (DEFAULT_ADMONITION_LABELS[type] ?? type.toUpperCase()),
		),
		...children,
	]);
}
