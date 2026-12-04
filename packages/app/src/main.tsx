import "./app.css";
import { configureLogger } from "@colibri-social/lib";
import { preloadEmojiFont } from "@colibri-social/ui";
import { render } from "solid-js/web";
import { App } from "./App";
import { captureHostReturn } from "./data/host-return";
import { captureWebLinkOutcome } from "./data/supporter-link";
import { installExternalLinkInterceptor } from "./native/open-external";
import { installQuitGuard } from "./native/quit-guard";
import { installSystemTimeFormat } from "./native/time-format";
import { installUpdater } from "./native/updater";
import { initSentry, logBreadcrumb } from "./sentry/init";
import { installChunkReload } from "./shell/chunk-load-error";
import {
	markChromeMode,
	restoreSystemWindowControls,
	syncFixedFrame,
} from "./shell/desktop/window-chrome";
import { dismissDocumentLaunchScreen } from "./shell/launch/LaunchScreen";

if (import.meta.env.PROD) {
	initSentry({
		dsn: import.meta.env.VITE_SENTRY_DSN,
		release: import.meta.env.VITE_APP_VERSION,
	});
}

configureLogger({ dev: import.meta.env.DEV, breadcrumb: logBreadcrumb });
void preloadEmojiFont();
installChunkReload();
captureWebLinkOutcome();
captureHostReturn();
installExternalLinkInterceptor();
installSystemTimeFormat();
installQuitGuard();
installUpdater();
restoreSystemWindowControls();
syncFixedFrame();
markChromeMode();

const root = document.getElementById("root");

if (root) render(() => <App />, root);

dismissDocumentLaunchScreen();
