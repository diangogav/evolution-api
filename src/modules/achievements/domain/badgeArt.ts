/** URLs of one badge at the two sizes the bucket holds, for 1x and 2x screens. */
export type BadgeArt = { src: string; src2x: string };

/** Turns the art folder of an achievement into its URLs, or null when it has no artwork. */
export type BadgeArtResolver = (artRef: string | null) => BadgeArt | null;

/** A badge revision folder: `achievements/<badge>-v<revision>/`. */
const ART_REF = /^achievements\/[A-Za-z0-9_-]+\/$/;

/**
 * Badges are served from the public assets route only: without a public base URL, or for
 * a ref that is not a badge folder, an achievement keeps its glyph.
 */
export function createBadgeArtResolver(publicBaseUrl: string | undefined): BadgeArtResolver {
	return (artRef) => {
		if (!publicBaseUrl || !artRef || !ART_REF.test(artRef)) {
			return null;
		}

		return {
			src: `${publicBaseUrl}/${artRef}128.webp`,
			src2x: `${publicBaseUrl}/${artRef}256.webp`,
		};
	};
}
