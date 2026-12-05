import { AltArrowLeftIcon } from "@solar-icons/solid/bold/alt-arrow-left";
import { AltArrowRightIcon } from "@solar-icons/solid/bold/alt-arrow-right";
import { IconButton } from "../IconButton/IconButton";

type LightboxNavProps = {
	index: number;
	count: number;
	opacity: number;
	go: (direction: -1 | 1) => void;
};

export const LightboxNav = (props: LightboxNavProps) => {
	return (
		<>
			<div
				data-lightbox-chrome=""
				class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-safe-offset-4"
				style={{ opacity: props.opacity }}
			>
				<IconButton
					label="Previous"
					variant="ghost"
					size="xl"
					icon={<AltArrowLeftIcon />}
					disabled={props.index === 0}
					class="pointer-events-auto border-transparent bg-black/40 text-white not-aria-disabled:hover:bg-white/15"
					onClick={() => props.go(-1)}
				/>
			</div>
			<div
				data-lightbox-chrome=""
				class="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-safe-offset-4 in-data-side-column:pr-[calc(var(--side-column-center,22px)+38px)]"
				style={{ opacity: props.opacity }}
			>
				<IconButton
					label="Next"
					variant="ghost"
					size="xl"
					icon={<AltArrowRightIcon />}
					disabled={props.index === props.count - 1}
					class="pointer-events-auto border-transparent bg-black/40 text-white not-aria-disabled:hover:bg-white/15"
					onClick={() => props.go(1)}
				/>
			</div>
		</>
	);
};
