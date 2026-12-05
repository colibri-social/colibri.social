import { cx } from "../../utils/cx";

export const SIDE_BACKING_UNDER_VAR = "--side-backing";

export const SIDE_BACKING_PANEL_VAR = "--side-backing-panel";

export const SIDE_BACKING_SCRIM_VAR = "--side-backing-scrim";

export const SIDE_BACKING_SHIFT_VAR = "--side-backing-shift";

const under = `var(${SIDE_BACKING_UNDER_VAR}, var(--background))`;

export const SideBacking = (props: { class?: string }) => {
	return (
		<span
			aria-hidden="true"
			data-side-backing=""
			class={cx(
				"pointer-events-none absolute inset-0 overflow-hidden rounded-full",
				props.class,
			)}
			style={{ background: under }}
		>
			<span
				class="absolute inset-0 bg-black"
				style={{ opacity: `var(${SIDE_BACKING_SCRIM_VAR}, 0)` }}
			/>
			<span
				class="absolute inset-y-0 left-0 w-[200vw]"
				style={{
					background: `var(${SIDE_BACKING_PANEL_VAR}, ${under})`,
					transform: `translate3d(var(${SIDE_BACKING_SHIFT_VAR}, 200vw), 0, 0)`,
				}}
			/>
		</span>
	);
};
