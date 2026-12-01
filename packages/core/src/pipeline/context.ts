import type { StyleSpecification } from '@maplibre/maplibre-gl-style-spec';
import type { GlyphOutline, SpriteAtlas } from '../types.js';
import {
	defaultFetch,
	type FetchFunction,
	getTile,
	type GlyphRange,
	loadGlyphRange,
	loadSpriteAtlas,
	PMTilesProtocol,
	resolveSources,
	type TileLoader,
} from '../sources/index.js';
import { LRUMap } from '../lru_cache.js';
import { getGlobalState, getLayerStyles, type StyleLayer } from './style_layer.js';

/**
 * How many points the traced glyph outlines of a {@link RenderContext} may hold: about 20 MB,
 * at about 80 bytes per point. Halos at fractional zooms each need outlines of their own, so
 * a long-lived renderer would otherwise keep tracing new ones without bound.
 */
export const OUTLINE_CACHE_POINTS = 250_000;

/** An empty cache of traced glyph outlines, holding up to `maxPoints` points. */
export function createOutlineCache(maxPoints = OUTLINE_CACHE_POINTS): LRUMap<GlyphOutline> {
	// One more for each outline, so that empty ones count too.
	return new LRUMap(maxPoints, ({ rings }) =>
		rings.reduce((points, ring) => points + ring.length, 1),
	);
}

/**
 * What rendering needs from a style besides the view: prepared once per style, so that
 * rendering many views of one style does not redo it. Shared by concurrent renders, so
 * nothing in it may depend on a view.
 */
export interface RenderContext {
	/** The style's layers, parsed. */
	layers: StyleLayer[];
	/** The style's sprite atlas. Only called when labels are rendered. */
	getSprite(): Promise<SpriteAtlas>;
	/** The style's sources, with TileJSON sources completed (see {@link resolveSources}). */
	getSources(): Promise<StyleSpecification['sources']>;
	loadTile: TileLoader;
	/**
	 * A range of 256 glyphs of a font stack, from the style's `glyphs`: `undefined` if it cannot
	 * be loaded.
	 */
	getGlyphRange(fontStack: string, start: number): Promise<GlyphRange | undefined>;
	/**
	 * Traced glyph outlines, by font stack, code point and halo edge, shared by renders. The
	 * least recently used are dropped beyond {@link OUTLINE_CACHE_POINTS}.
	 */
	outlines: LRUMap<GlyphOutline>;
}

/** A context without any caching, for rendering a single view. */
export function createRenderContext(
	style: StyleSpecification,
	baseFetch: FetchFunction = defaultFetch,
): RenderContext {
	const fetchFn = new PMTilesProtocol(baseFetch).fetch;
	return {
		layers: getLayerStyles(style.layers, getGlobalState(style)),
		getSprite: () => loadSpriteAtlas(style, fetchFn),
		getSources: async () => (await resolveSources(style.sources, fetchFn)).sources,
		loadTile: (url, z, x, y) => getTile(url, z, x, y, fetchFn),
		getGlyphRange: (fontStack, start) =>
			typeof style.glyphs === 'string'
				? loadGlyphRange(style.glyphs, fontStack, start, fetchFn)
				: Promise.resolve(undefined),
		outlines: createOutlineCache(),
	};
}
