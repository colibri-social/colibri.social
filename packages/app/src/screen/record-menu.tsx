import { copyText, RecordContextMenu, toast } from "@colibri-social/ui";
import type { JSX } from "solid-js";
import { openInRecordExplorer } from "../native/open-in-explorer";

const ROLE_COLLECTION = "social.colibri.beta.role";

export const roleAtUri = (community: string, rkey: string) => {
	return `at://${community}/${ROLE_COLLECTION}/${rkey}`;
};

const copyAtUri = (uri: string) => {
	void copyText(uri).then((copied) => {
		if (copied) toast.success("AT-URI copied");
	});
};

export const withRecordMenu = (
	uri: string | undefined,
	element: JSX.Element,
	options: { label: string; inline?: boolean },
) => {
	if (!uri) return element;

	return (
		<RecordContextMenu
			label={options.label}
			class={options.inline ? "inline" : undefined}
			onCopyAtUri={() => copyAtUri(uri)}
			onShowInExplorer={() => openInRecordExplorer(uri)}
		>
			{element}
		</RecordContextMenu>
	);
};
