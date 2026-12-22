import { Show } from "solid-js";
import { cx } from "../../utils/cx";
import { systemLocale } from "../../utils/locale";
import type {
	BridgeHistoryImport,
	BridgeHistoryLimit,
	BridgeRoomAccess,
} from "./BridgeLinks";

const numberFormat = new Intl.NumberFormat("en");

const FAILURES: Record<BridgeRoomAccess, string> = {
	noAccess:
		"The bridge can't see this room. Give it permission to view the room, and the import continues on its own.",
	noHistory:
		"The bridge can't read this room's earlier messages. Give it permission to read the message history, and the import continues on its own.",
};

const formatDate = (value: Date | string) => {
	return new Intl.DateTimeFormat(systemLocale(), {
		dateStyle: "medium",
	}).format(value instanceof Date ? value : new Date(value));
};

const limitLabel = (limited: BridgeHistoryLimit) => {
	const span = limited.days === 1 ? "day" : `${limited.days} days`;

	return limited.reason === "members"
		? `This server has more than 1,000 members, so the import covers the last ${span} only.`
		: `A linked channel has more than 10,000 messages in the range you picked, so the import covers the last ${span} only.`;
};

const clampPercent = (value: number | undefined) => {
	return Math.round(Math.min(100, Math.max(0, value ?? 0)));
};

const importLabel = (saved: BridgeHistoryImport) => {
	const date = formatDate(saved.requestedAt);
	const count = numberFormat.format(saved.imported);

	if (saved.state === "done") return `Imported ${date}, ${count} messages.`;

	if (saved.state === "queued") {
		const waiting = "Waiting for another import in this Space to finish.";

		return saved.imported > 0
			? `${waiting} ${count} messages imported so far.`
			: waiting;
	}

	if (saved.state === "failed" && saved.failure) {
		return FAILURES[saved.failure];
	}

	if (saved.state === "failed") {
		return `The import from ${date} stopped after ${count} messages. Choose a range again to retry.`;
	}

	const reached = saved.reached ? `, up to ${formatDate(saved.reached)}` : "";

	return `Importing since ${date}: ${clampPercent(saved.progress)}%, ${count} messages${reached}.`;
};

export const BridgeImportStatus = (props: { saved: BridgeHistoryImport }) => {
	return (
		<div data-bridge-import={props.saved.state} class="flex flex-col gap-1">
			<Show when={props.saved.state === "running"}>
				<div
					role="progressbar"
					aria-label="History import"
					aria-valuemin={0}
					aria-valuemax={100}
					aria-valuenow={clampPercent(props.saved.progress)}
					class="h-1.5 w-full overflow-hidden rounded-full bg-muted"
				>
					<div
						class="h-full rounded-full bg-primary"
						style={{ width: `${clampPercent(props.saved.progress)}%` }}
					/>
				</div>
			</Show>
			<span
				class={cx(
					"text-xs text-pretty",
					props.saved.state === "failed"
						? "text-destructive"
						: "text-muted-foreground",
				)}
			>
				{importLabel(props.saved)}
			</span>
			<Show when={props.saved.state !== "failed" && props.saved.limited}>
				{(limited) => (
					<span class="text-xs text-pretty text-muted-foreground">
						{limitLabel(limited())}
					</span>
				)}
			</Show>
		</div>
	);
};
