import {
	ChatSettings,
	HIDDEN_MESSAGES_COPY,
	ListGroup,
	ToggleRow,
} from "@colibri-social/ui";
import { createSignal, Show } from "solid-js";
import {
	isKnownBlueskyClientID,
	normalizeBskyClientBase,
	setBlueskyClient,
} from "../../../data/bluesky-client";
import { doubleTapReactionChange } from "../../../data/preferences/client";
import { canSeeHiddenMessages } from "../../../data/preferences/moderation";
import { useData } from "../../../data/store";
import type { Platform } from "../../../screen/platform";
import { createReactionPicker } from "../../channel/composer/media/reaction-picker";

export default function ChatPage(props: { platform: Platform }) {
	const data = useData();

	const client = () => {
		return data.preferences.client();
	};

	const [domainError, setDomainError] = createSignal<string>();

	const picker = createReactionPicker({
		packs: () => data.emoji.packs(undefined),
		customEmoji: (uri) => data.emoji.pickerEmoji(undefined, uri),
	});

	const reactionCustomEmoji = () => {
		const uri = client().controls.doubleTapReactionCustomEmoji;

		return uri ? data.emoji.pickerEmoji(undefined, uri) : undefined;
	};

	const moderatesAnySpace = () => {
		return (data.communities.value() ?? []).some(canSeeHiddenMessages);
	};

	const choice = () => {
		const id = client().blueskyClient;

		return isKnownBlueskyClientID(id) ? id : "linked";
	};

	return (
		<div class="flex w-full min-w-0 flex-col gap-6">
			<ChatSettings
				linkPreviews={client().linkEmbedsByDefault}
				onLinkPreviewsChange={(show) =>
					void data.preferences.setClient({ linkEmbedsByDefault: show })
				}
				warnOnExternalLinks={client().warnOnExternalLinks}
				onWarnOnExternalLinksChange={(warn) =>
					void data.preferences.setClient({ warnOnExternalLinks: warn })
				}
				blueskyClient={choice()}
				onBlueskyClientChange={(next) => {
					setDomainError(undefined);

					void setBlueskyClient(
						data.preferences,
						next === "linked" ? undefined : next,
					);
				}}
				customClientDomain={client().customBlueskyClientBase}
				onCustomClientDomainSave={(domain) => {
					if (!normalizeBskyClientBase(domain)) {
						setDomainError("Enter an address like example.com.");

						return;
					}

					setDomainError(undefined);
					void setBlueskyClient(data.preferences, "custom", domain);
				}}
				customClientDomainError={domainError()}
				gifLoopLimit={client().gifLoopLimit}
				onGifLoopLimitChange={(limit) =>
					void data.preferences.setClient({ gifLoopLimit: limit })
				}
				autoplayGifs={client().autoplayGifs}
				onAutoplayGifsChange={(autoplay) =>
					void data.preferences.setClient({
						autoplayGifs: autoplay ? undefined : false,
					})
				}
				gestures={props.platform === "mobile" ? client().controls : undefined}
				onGesturesChange={(change) =>
					void data.preferences.setClient({ controls: change })
				}
				onPickReactionEmoji={() =>
					picker.open(
						(emoji, uri) =>
							void data.preferences.setClient(
								doubleTapReactionChange(emoji, uri),
							),
					)
				}
				reactionCustomEmoji={reactionCustomEmoji()}
				shareActivity={data.preferences.shareActivity()}
				onShareActivityChange={(share) =>
					void data.preferences.setShareActivity(share)
				}
				listeningSource={data.preferences.listeningSource()}
				onListeningSourceChange={(source) =>
					void data.preferences.setListeningSource(source)
				}
				platform={props.platform}
			/>
			<Show when={moderatesAnySpace()}>
				<ListGroup label={HIDDEN_MESSAGES_COPY.group}>
					<ToggleRow
						title={HIDDEN_MESSAGES_COPY.setting}
						description={HIDDEN_MESSAGES_COPY.settingDescription}
						checked={!client().hideModeratedMessages}
						onChange={(show) =>
							void data.preferences.setClient({
								hideModeratedMessages: !show,
							})
						}
					/>
				</ListGroup>
			</Show>
			<picker.Sheet />
		</div>
	);
}
