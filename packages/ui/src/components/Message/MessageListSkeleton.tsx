import { For, onCleanup, onMount } from "solid-js";
import type { ChatPlatform } from "./layout";
import { MessageRowSkeleton } from "./MessageSkeletons";
import { SKELETON_ROWS } from "./message-list-constants";

const skeletonPattern = [
	{ lines: 1 },
	{ lines: 1, continuation: true },
	{ lines: 2 },
	{ lines: 1, reply: true },
	{ lines: 1, continuation: true },
	{ lines: 3 },
];

export const MessageListSkeleton = (props: {
	platform: ChatPlatform;
	position: "top" | "bottom";
}) => {
	let block: HTMLDivElement | undefined;

	onMount(() => {
		if (!block || typeof IntersectionObserver === "undefined") return;

		const element = block;

		const observer = new IntersectionObserver((entries) => {
			const entry = entries.at(-1);

			if (!entry) return;

			element.toggleAttribute("data-offscreen", !entry.isIntersecting);
		});

		observer.observe(element);
		onCleanup(() => observer.disconnect());
	});

	return (
		<div
			ref={block}
			aria-hidden="true"
			data-message-list-skeleton={props.position}
			class="flex flex-col"
		>
			<For each={Array.from({ length: SKELETON_ROWS }, (_, index) => index)}>
				{(index) => {
					const shape = skeletonPattern[index % skeletonPattern.length];

					return (
						<MessageRowSkeleton
							platform={props.platform}
							lines={shape?.lines}
							continuation={shape?.continuation}
							reply={shape?.reply}
							nameWidth={64 + ((index * 37) % 60)}
						/>
					);
				}}
			</For>
		</div>
	);
};
