import { createEffect, createMemo, createSignal, on, Show } from "solid-js";
import { Button } from "../Button/Button";
import { Modal, ModalContent } from "../Modal/Modal";
import {
	Select,
	type SelectOption,
	type SelectPlatform,
} from "../Select/Select";

export type MemberAction = "kick" | "ban";

export type HideMessagesWindow = "lastHour" | "lastDay" | "lastWeek" | "all";

export type MemberActionDialogProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	kind: MemberAction;
	name: string;
	requiresApproval?: boolean;
	platform?: SelectPlatform;
	onConfirm: (hideMessages?: HideMessagesWindow) => void | Promise<void>;
};

const KEEP_MESSAGES = "none";

const HIDE_MESSAGES_OPTIONS: SelectOption[] = [
	{ value: KEEP_MESSAGES, label: "Don't hide" },
	{ value: "lastHour", label: "From the last hour" },
	{ value: "lastDay", label: "From the last 24 hours" },
	{ value: "lastWeek", label: "From the last 7 days" },
	{ value: "all", label: "All messages" },
];

export const memberActionTitle = (kind: MemberAction, name: string) => {
	return kind === "kick"
		? `Kick ${name} from this Space?`
		: `Ban ${name} from this Space?`;
};

export const memberActionDescription = (
	kind: MemberAction,
	requiresApproval?: boolean,
) => {
	if (kind === "ban") {
		return "They lose access to this Space. Hidden messages stay visible to moderators. Revoke the ban to let them back in.";
	}

	return requiresApproval
		? "Their request to rejoin will need approval again."
		: "They can rejoin with an invite link at any time.";
};

export const MemberActionDialog = (props: MemberActionDialogProps) => {
	const [busy, setBusy] = createSignal(false);
	const [hideMessages, setHideMessages] = createSignal(KEEP_MESSAGES);

	const open = createMemo(() => props.open);

	createEffect(
		on(open, (isOpen) => {
			if (!isOpen) return;

			setBusy(false);
			setHideMessages(KEEP_MESSAGES);
		}),
	);

	const chosenWindow = () => {
		const value = hideMessages();

		return props.kind === "ban" && value !== KEEP_MESSAGES
			? (value as HideMessagesWindow)
			: undefined;
	};

	const handleOpenChange = (open: boolean) => {
		if (!open && busy()) return;

		props.onOpenChange(open);
	};

	const confirm = () => {
		setBusy(true);

		Promise.resolve()
			.then(() => props.onConfirm(chosenWindow()))
			.then(
				() => props.onOpenChange(false),
				() => undefined,
			)
			.finally(() => setBusy(false));
	};

	return (
		<Modal open={props.open} onOpenChange={handleOpenChange}>
			<ModalContent
				title={memberActionTitle(props.kind, props.name)}
				description={memberActionDescription(
					props.kind,
					props.requiresApproval,
				)}
				footer={
					<>
						<Button
							variant="secondary"
							disabled={busy()}
							onClick={() => props.onOpenChange(false)}
						>
							Cancel
						</Button>
						<Button variant="destructive" loading={busy()} onClick={confirm}>
							{props.kind === "kick" ? "Kick" : "Ban"}
						</Button>
					</>
				}
			>
				<Show when={props.kind === "ban"}>
					<Select
						platform={props.platform}
						label="Hide their messages"
						options={HIDE_MESSAGES_OPTIONS}
						value={hideMessages()}
						disabled={busy()}
						onChange={setHideMessages}
					/>
				</Show>
			</ModalContent>
		</Modal>
	);
};
