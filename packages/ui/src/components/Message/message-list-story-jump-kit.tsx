import { createSignal, Show } from "solid-js";
import { within } from "storybook/test";
import { Button } from "../Button/Button";
import { COMPOSER_TYPING_INSET, Composer } from "../Composer/Composer";
import type { MessageListHandle } from "./MessageList";
import { ChannelView, createChannel } from "./message-list-story-kit";

export const JumpCardScenario = (props: { platform: "desktop" | "mobile" }) => {
	const channel = createChannel();
	const [inset, setInset] = createSignal(0);
	const [jumps, setJumps] = createSignal(0);
	let handle: MessageListHandle | undefined;
	const mobile = props.platform === "mobile";

	return (
		<div
			data-jump-scenario=""
			class="flex flex-col bg-background"
			style={{ height: mobile ? "874px" : "760px" }}
		>
			<div class="flex flex-wrap gap-2 p-2">
				<Button variant="secondary" onClick={() => channel.receive()}>
					Receive message
				</Button>
				<Button
					variant="secondary"
					onClick={() => {
						channel.openAround(5000);
						handle?.jumpTo("m5000");
					}}
				>
					Open history
				</Button>
				<Show when={mobile}>
					<Button variant="secondary" onClick={() => setInset(320)}>
						Open keyboard
					</Button>
				</Show>
				<output data-jump-count="" class="self-center text-sm">
					{jumps()}
				</output>
			</div>
			<div
				class="flex min-h-0 flex-col"
				style={{ height: `calc(100% - 52px - ${inset()}px)` }}
			>
				<ChannelView
					channel={channel}
					platform={props.platform}
					height="100%"
					listProps={{
						ref: (value) => {
							handle = value;
						},
						onJump: () => setJumps((count) => count + 1),
						bottomInset: mobile ? COMPOSER_TYPING_INSET : undefined,
						jumpLift: mobile ? COMPOSER_TYPING_INSET - 4 : undefined,
					}}
					footer={
						<Show when={mobile}>
							<Composer platform="mobile" channelName="general" safeBottom />
						</Show>
					}
				/>
			</div>
		</div>
	);
};

export const jumpCardOf = (canvas: HTMLElement) => {
	return canvas.querySelector<HTMLElement>(
		"[data-message-list-jump]",
	) as HTMLElement;
};

export const jumpCardButton = (canvas: HTMLElement) => {
	return within(jumpCardOf(canvas)).getByRole("button");
};
