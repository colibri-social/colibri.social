export const BLOG_DID = "did:plc:mprdjqjluoswa7awzggaggj3";
export const BLOG_PDS = "https://colibri.social";

const PUBLICATION_COLLECTION = "site.standard.publication";
export const DOCUMENT_COLLECTION = "site.standard.document";

const PUBLICATION_RKEY = "3mfxcgv6u7c23";
export const PUBLICATION_URI = `at://${BLOG_DID}/${PUBLICATION_COLLECTION}/${PUBLICATION_RKEY}`;

export const BLOG_BASE_URL = "https://blog.colibri.social";

export const postUrl = (rkey: string) => {
	return `${BLOG_BASE_URL}/a/${encodeURIComponent(rkey)}`;
};

export const documentUri = (rkey: string) => {
	return `at://${BLOG_DID}/${DOCUMENT_COLLECTION}/${rkey}`;
};

export const BLOG_FEED_URL = `${BLOG_BASE_URL}/feed`;
