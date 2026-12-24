import { type Setter, Show } from "solid-js";
import { cx } from "../../utils/cx";

type LightboxAltTextProps = {
	alt: string | undefined;
	opacity: number;
	expanded: boolean;
	setExpanded: Setter<boolean>;
};

export const LightboxAltText = (props: LightboxAltTextProps) => {
	return (
		<Show when={props.alt}>
			{(alt) => (
				<div
					data-lightbox-chrome=""
					class="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center px-safe-offset-4 pt-10 pb-safe-offset-4"
					style={{
						opacity: props.opacity,
						transition: `opacity calc(160ms * var(--motion-scale)) ease-out`,
					}}
				>
					<div
						data-lightbox-alt-panel=""
						class="pointer-events-auto flex max-w-[640px] flex-col items-start gap-1 rounded-control-lg bg-black/85 px-3 py-2"
					>
						<p
							data-lightbox-alt=""
							class={cx(
								"m-0 text-sm text-pretty text-white/90",
								props.expanded
									? "max-h-[40dvh] overflow-y-auto overscroll-contain"
									: "line-clamp-2",
							)}
						>
							<span class="mr-1.5 rounded-badge bg-white/15 px-1 text-xs font-bold">
								ALT
							</span>
							{alt()}
						</p>
						<Show when={alt().length > 120}>
							<button
								type="button"
								class="cursor-pointer rounded-control-xs border-0 bg-transparent p-0 text-xs font-semibold text-white/70 hover:text-white"
								aria-expanded={props.expanded}
								onClick={() => props.setExpanded((value) => !value)}
							>
								{props.expanded ? "Show less" : "Show more"}
							</button>
						</Show>
					</div>
				</div>
			)}
		</Show>
	);
};
