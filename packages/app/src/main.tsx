import "./app.css";
import { configureLogger } from "@colibri-social/lib";
import { preloadEmojiFont } from "@colibri-social/ui";
import { render } from "solid-js/web";
import { App } from "./App";
import { captureHostReturn } from "./data/host-return";
import { captureWebLinkOutcome } from "./data/supporter-link";
import { installDistributionChannel } from "./native/app-store";
import { installExternalLinkInterceptor } from "./native/open-external";
import { installQuitGuard } from "./native/quit-guard";
import { installSystemTimeFormat } from "./native/time-format";
import { installUpdater } from "./native/updater";
import { logBreadcrumb } from "./sentry/init";
import { startSentry } from "./sentry/opt-out";
import { installSignalReporting } from "./sentry/signals";
import { installChunkReload } from "./shell/chunk-load-error";
import {
	markChromeMode,
	restoreSystemWindowControls,
	syncFixedFrame,
} from "./shell/desktop/window-chrome";
import { installKeyboardBlur } from "./shell/keyboard-blur";
import { dismissDocumentLaunchScreen } from "./shell/launch/LaunchScreen";

startSentry();
installSignalReporting();

configureLogger({ dev: import.meta.env.DEV, breadcrumb: logBreadcrumb });
void preloadEmojiFont();
installChunkReload();
captureWebLinkOutcome();
captureHostReturn();
installExternalLinkInterceptor();
installSystemTimeFormat();
installQuitGuard();
installKeyboardBlur();
installUpdater();
void installDistributionChannel();
restoreSystemWindowControls();
syncFixedFrame();
markChromeMode();

const root = document.getElementById("root");

if (root) render(() => <App />, root);

dismissDocumentLaunchScreen();
