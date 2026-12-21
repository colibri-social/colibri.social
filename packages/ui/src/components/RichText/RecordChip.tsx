import type { JSX } from "solid-js";
import type { RichTextResolvers } from "./context";

export const RecordChip = (props: {
	uri?: string;
	ctx: RichTextResolvers;
	children: JSX.Element;
}) => {
	return (
		<>
			{(() => {
				const uri = props.uri;
				const wrap = props.ctx.wrapRecord;

				return uri && wrap ? wrap(uri, props.children) : props.children;
			})()}
		</>
	);
};
