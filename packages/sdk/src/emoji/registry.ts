import { createEmojiRegistry } from "./provider.js";
import { bluemojiProvider } from "./providers/bluemoji.js";

/**
 * The default emoji registry.
 */
export const emojiRegistry = createEmojiRegistry([bluemojiProvider]);

/**
 * The provider ID new emoji use when none is given.
 */
export const DEFAULT_EMOJI_PROVIDER = bluemojiProvider.id;
