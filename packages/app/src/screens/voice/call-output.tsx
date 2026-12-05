import { type CallControlSize, CallOutputControl } from "@colibri-social/ui";
import { Show } from "solid-js";
import { voice } from "../../data/voice";
import { createCallAudioRoutes } from "../../native/call-audio-route";

export const CallOutput = (props: { size?: CallControlSize }) => {
	const output = createCallAudioRoutes(() => !!voice.current());

	return (
		<Show when={output.routes().length > 1}>
			<CallOutputControl
				routes={output.routes()}
				onSelect={output.select}
				size={props.size}
			/>
		</Show>
	);
};
