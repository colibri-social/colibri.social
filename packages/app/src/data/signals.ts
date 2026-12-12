type SignalLevel = "info" | "warning";

export type SignalReport = {
	level?: SignalLevel;
	tags?: Record<string, string>;
	details?: Record<string, unknown>;
};

type SignalSink = (name: string, report: SignalReport) => void;

let sink: SignalSink = () => {};

export const setSignalSink = (next: SignalSink): void => {
	sink = next;
};

export const emitSignal = (name: string, report: SignalReport = {}): void => {
	sink(name, report);
};
