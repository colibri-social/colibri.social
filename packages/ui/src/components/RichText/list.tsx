import {
	type ColibriRichTextFacet,
	indentWidthAt,
	resolveListDepths,
} from "@colibri-social/lib";
import type { JSX } from "solid-js";
import { field, listFeatureOf } from "./facet-utils";

type ListItem = { facet: ColibriRichTextFacet; children: Array<ListNode> };
type ListNode = { ordered: boolean; items: Array<ListItem> };
type ListLevel = { node: ListNode; lastItem?: ListItem };

const BULLET_CLASS = ["list-disc", "list-[circle]", "list-[square]"];
const MAX_LIST_DEPTH = 10;

export const renderList = (
	items: Array<ColibriRichTextFacet>,
	byteAt: (index: number) => string | undefined,
	inline: (start: number, end: number) => Array<JSX.Element>,
): Array<JSX.Element> => {
	const depths = resolveListDepths(
		items.map((facet) => {
			const feature = listFeatureOf(facet);
			const indent = feature ? field(feature, "indent") : undefined;

			return {
				indent: indent === undefined ? undefined : Number(indent),
				indentWidth: indentWidthAt(byteAt, facet.index.byteStart),
			};
		}),
	);

	const roots: Array<ListNode> = [];
	const levels: Array<ListLevel> = [];

	const attach = (node: ListNode): boolean => {
		if (levels.length === 0) {
			roots.push(node);

			return true;
		}

		const host = levels[levels.length - 1].lastItem;

		if (!host) return false;

		host.children.push(node);

		return true;
	};

	for (const [index, facet] of items.entries()) {
		const feature = listFeatureOf(facet);
		const ordered = !!feature && !!field(feature, "ordered");
		const depth = Math.min(depths[index], MAX_LIST_DEPTH);

		while (levels.length > depth + 1) levels.pop();

		while (levels.length < depth + 1) {
			const node: ListNode = { ordered, items: [] };

			if (!attach(node)) break;

			levels.push({ node });
		}

		let level = levels[levels.length - 1];

		if (level.node.ordered !== ordered && level.node.items.length > 0) {
			levels.pop();

			const sibling: ListNode = { ordered, items: [] };

			if (attach(sibling)) {
				level = { node: sibling };
				levels.push(level);
			} else {
				levels.push(level);
			}
		}

		const item: ListItem = { facet, children: [] };

		level.node.items.push(item);
		level.lastItem = item;
	}

	const renderNode = (node: ListNode, depth: number): JSX.Element => {
		const children = node.items.map((item) => (
			<li>
				{inline(item.facet.index.byteStart, item.facet.index.byteEnd)}
				{item.children.map((child) => renderNode(child, depth + 1))}
			</li>
		));

		const spacing = depth === 0 ? "my-1 pl-1" : "my-0 pl-4";

		return node.ordered ? (
			<ol data-facet-type="list" class={`list-inside list-decimal ${spacing}`}>
				{children}
			</ol>
		) : (
			<ul
				data-facet-type="list"
				class={`list-inside ${BULLET_CLASS[depth % BULLET_CLASS.length]} ${spacing}`}
			>
				{children}
			</ul>
		);
	};

	return roots.map((root) => renderNode(root, 0));
};
