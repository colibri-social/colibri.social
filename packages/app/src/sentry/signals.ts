import { isNativeShell } from "../auth/native";
import { setSignalSink } from "../data/signals";
import { detectInstallChannel } from "../native/updater";
import { reportSignal, setReportTag } from "./report";

export const installSignalReporting = (): void => {
	setSignalSink((name, report) => {
		reportSignal(name, {
			level: report.level,
			tags: report.tags,
			contexts: report.details ? { details: report.details } : undefined,
		});
	});

	if (!isNativeShell()) return;

	void detectInstallChannel().then((channel) => {
		setReportTag("install.channel", channel);
	});
};
