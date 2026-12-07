import { StorageNotice } from "@colibri-social/ui";
import { Show } from "solid-js";
import { hostingStatus } from "../../data/polyfill/hosting-status";
import { storageNoticeOf } from "../../data/polyfill/notice";

export const AccountStorageNotice = () => {
	return (
		<Show when={storageNoticeOf(hostingStatus())}>
			{(notice) => (
				<StorageNotice state={notice().state} progress={notice().progress} />
			)}
		</Show>
	);
};
