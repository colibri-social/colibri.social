import { Show } from "solid-js";
import { Button } from "../Button/Button";
import { ErrorState } from "../ErrorState/ErrorState";

export type SpaceUnavailableProps = {
	name: string;
	host: string;
	onRetry?: () => unknown;
	retrying?: boolean;
	onLeave?: () => unknown;
	variant?: "screen" | "inline";
	class?: string;
};

export const SpaceUnavailable = (props: SpaceUnavailableProps) => {
	return (
		<ErrorState
			variant={props.variant}
			title={`${props.name} can't be reached right now`}
			description={`${props.name} is hosted by ${props.host}, which is currently not responding. Nothing you've sent is lost, and the Space opens again on its own once they're back.`}
			onRetry={props.onRetry}
			retrying={props.retrying}
			actions={
				<Show when={props.onLeave}>
					{(onLeave) => (
						<Button
							block={props.variant !== "inline"}
							variant="tertiary"
							onClick={() => onLeave()()}
						>
							Leave Space
						</Button>
					)}
				</Show>
			}
			class={props.class}
		/>
	);
};
