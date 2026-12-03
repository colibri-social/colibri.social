import { For } from "solid-js";
import { cx } from "../../utils/cx";
import { ReactionChip } from "../MessageActions/ReactionBar";

export type EmojiThemePreviewProps = {
	src: string;
	name: string;
	class?: string;
};

const THEMES = [
	{ id: "dark", label: "Dark", shadow: false },
	{ id: "light", label: "Light", shadow: true },
] as const;

export const EmojiThemePreview = (props: EmojiThemePreviewProps) => {
	return (
		<div
			role="img"
			aria-label="Emoji preview"
			data-emoji-theme-preview=""
			class={cx("grid grid-cols-2 gap-2", props.class)}
		>
			<For each={THEMES}>
				{(theme) => {
					const glyph = (size: string) => {
						return (
							<img
								src={props.src}
								alt=""
								draggable={false}
								class={cx(
									size,
									"object-contain",
									theme.shadow && "emoji-shadow",
								)}
							/>
						);
					};

					return (
						<div
							inert
							data-theme={theme.id}
							class="flex min-w-0 flex-col gap-2 rounded-control border border-border bg-background p-3 text-foreground"
						>
							<span class="text-xs font-semibold text-muted-foreground">
								{theme.label}
							</span>
							<p class="m-0 text-base leading-message">
								{"Looks great "}
								<span class="inline-block size-[1.375em] align-text-bottom">
									{glyph("size-full")}
								</span>
							</p>
							<div class="flex">
								<ReactionChip
									emoji={props.name}
									label={props.name}
									count={1}
									renderEmoji={() => glyph("size-4")}
								/>
							</div>
						</div>
					);
				}}
			</For>
		</div>
	);
};
