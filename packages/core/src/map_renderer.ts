import type { StyleSpecification } from '@maplibre/maplibre-gl-style-spec';
import { IncompleteRenderError } from './errors.js';
import { createOutlineCache, type RenderContext } from './pipeline/context.js';
import { drawMap } from './pipeline/render.js';
import { getGlobalState, getLayerStyles, type GlobalState } from './pipeline/style_layer.js';
import { SVGRenderer } from './renderer/svg/index.js';
import type { LabelMode, Renderer, SpriteAtlas } from './types.js';
import {
	type FetchFunction,
	type GlyphRange,
	imageAtlas,
	loadGlyphRange,
	loadSprite,
	PMTilesProtocol,
	resolveSources,
	TileCache,
	toFetchFunction,
	type StyleImage,
	withImages,
} from './sources/index.js';
import { MAX_LATITUDE, mercatorToLonLat, type Padding, Point2D, Projection } from './geo/index.js';
import { checkSources, checkStyle, unloadedSourceWarning } from './pipeline/support.js';

/** Options for {@link SVGMapRenderer}: what stays the same for every view of the map. */
export interface SVGMapRendererOptions {
	/**
	 * The MapLibre style to render.
	 *
	 * A source may list its tile URLs (`tiles: [...]`) or point at a TileJSON document
	 * (`url: '.../tiles.json'`), which is fetched once, like the sprite, with
	 * {@link SVGMapRendererOptions.fetch}. As in MapLibre GL JS, `tiles`, `minzoom`,
	 * `maxzoom` and the like come from the document unless the style sets them, and
	 * relative tile URLs are resolved against the document's URL. A PMTiles archive
	 * (`url: 'pmtiles://https://.../tiles.pmtiles'`) is read as with the `pmtiles` protocol in
	 * MapLibre GL JS, which needs no setup here. A GeoJSON source's `data`
	 * may be a URL too. A source whose TileJSON or GeoJSON cannot be loaded is left out, and
	 * the next render tries again.
	 */
	style: StyleSpecification;
	/**
	 * Whether and how to draw the style's symbol layers, its labels and icons:
	 *
	 * - `'none'`: neither labels nor icons.
	 * - `'text'`: labels as `<text>` naming the style's fonts (`text-font`), which whatever
	 *   displays the SVG resolves, so they show in the intended typeface only where that font
	 *   is installed. In PNG output, with the fonts given by `fonts`.
	 * - `'glyphs'`: labels as the style's own glyphs (`glyphs`), the letter shapes MapLibre
	 *   draws, traced into outlines: exact in every viewer and editor, but not text. Each
	 *   glyph is defined once and reused.
	 * - `'glyphs-text'`: as `'glyphs'`, with the text laid invisibly over the outlines, so labels
	 *   stay selectable and searchable. (In PNG output, the same as `'glyphs'`.)
	 *
	 * Labels are placed as in MapLibre: at points, inside each polygon at the point farthest
	 * from its edges, and along lines; labels and icons that would overlap one placed before
	 * are left out, from the top layer down. With glyphs, they are laid out with MapLibre's
	 * own metrics; as text, with the widths of Noto Sans. A style without `glyphs`, or glyphs
	 * that cannot be loaded, fall back to `'text'`, reported through `onWarning`. Labels in
	 * scripts whose letters combine (Indic scripts, Thai, Khmer, …) or with letters that carry
	 * marks are drawn as text in every mode, as MapLibre draws them with the browser's fonts.
	 * @defaultValue `'none'`, or as given by {@link SVGMapRendererOptions.renderLabels}
	 */
	labels?: LabelMode;
	/**
	 * Draw the style's labels and icons.
	 * @deprecated Use {@link SVGMapRendererOptions.labels}: `true` is `'glyphs-text'`, `false`
	 *   is `'none'`.
	 * @defaultValue `false`
	 */
	renderLabels?: boolean;
	/**
	 * How much memory the fetched tiles may take, in bytes. Tiles are kept so that
	 * rendering an overlapping view does not fetch them again; beyond this size, the least
	 * recently used ones are dropped. `0` keeps none.
	 *
	 * Tiles are kept for the lifetime of the instance, regardless of the HTTP caching
	 * headers they were served with; see {@link SVGMapRenderer.clearCache}.
	 * @defaultValue `134217728` (128 MB)
	 */
	tileCacheSize?: number;
	/**
	 * Loads tiles, sprites, TileJSON documents and GeoJSON data, like `fetch`, which is the default. Pass your own to send
	 * headers, go through a proxy, or keep tiles in a cache on disk.
	 *
	 * It is called with the URL only, except to read part of a file, a PMTiles archive: then
	 * also with `{ headers: { Range: 'bytes=…' } }`, which it should pass on.
	 *
	 * It must return a real `Response`, and its status matters: a 404 or 204 means the
	 * server has no such tile, which is remembered (see {@link SVGMapRendererOptions.tileCacheSize}); any other
	 * error status, or a rejected promise, counts as failed, and the next render tries
	 * again.
	 * @defaultValue the global `fetch`
	 */
	fetch?: FetchFunction;
	/**
	 * Called with a message for each part of the style the renderer does not draw: a layer
	 * type, a layer property, a source, or a TileJSON document, GeoJSON data, sprite, glyph
	 * range or tile that could not be loaded. Each message is reported once per instance.
	 * Pass `() => {}` to silence them.
	 *
	 * A tile or sprite fails to load on a network error or an HTTP error status, which is
	 * part of the message; the render still resolves, with gaps where the tiles lie or
	 * without the sprite's icons. A tile the server answers with 404 or 204 does not exist,
	 * and is not reported. Messages about tiles name their URL template, not each tile.
	 *
	 * Properties that make no difference to a flat, north-up map (e.g. `*-pitch-alignment`)
	 * are not reported, nor are symbol layers unless {@link SVGMapRendererOptions.labels}
	 * is set.
	 * @defaultValue `console.warn`
	 */
	onWarning?: (message: string) => void;
	/**
	 * Reject a render whose map is incomplete, instead of resolving with gaps: with an
	 * {@link IncompleteRenderError} that lists what could not be loaded, after the render ran
	 * to the end. It counts what this render needed and could not load: tiles, the sprite,
	 * glyphs, TileJSON documents and GeoJSON data. A tile the server answers with 404 or 204
	 * does not exist, and does not count.
	 *
	 * Without it, such a render resolves, and the failures are only reported through
	 * {@link SVGMapRendererOptions.onWarning}, once per instance. With it, every render
	 * checks for itself, so it suits servers that must not deliver an incomplete image.
	 * @defaultValue `false`
	 */
	strict?: boolean;
	/**
	 * Values for the style's global state, read by `global-state` expressions, e.g. to
	 * switch the language or a theme of a style. They override the defaults in the style's
	 * `state`, like `map.setGlobalStateProperty(name, value)` in MapLibre GL JS.
	 * @defaultValue the defaults of the style's `state`
	 */
	globalState?: GlobalState;
	/**
	 * Images that the style uses besides those of its sprite, like `map.addImage(id, image,
	 * { pixelRatio, sdf })` in MapLibre GL JS: for `icon-image`, `fill-pattern`, `line-pattern`
	 * and `background-pattern`, by their `id`, which no sprite id is put before. An SDF image is
	 * colored by `icon-color` and its halo, like one of the sprite.
	 *
	 * As in MapLibre GL JS, where `addImage` fails for an id that exists, an image of the sprite
	 * with the same id is drawn instead, reported through
	 * {@link SVGMapRendererOptions.onWarning}. In an SVG, each image is a data URI of a PNG file
	 * without compression.
	 * @defaultValue none
	 */
	images?: readonly StyleImage[];
}

/** Default for {@link SVGMapRendererOptions.tileCacheSize}: 128 MB. */
export const DEFAULT_TILE_CACHE_SIZE = 128 * 1024 * 1024;

/** The view to render: size, centre and zoom. */
export interface ViewOptions {
	/**
	 * Width of the image in pixels.
	 * @defaultValue `1024`
	 */
	width?: number;
	/**
	 * Height of the image in pixels.
	 * @defaultValue `1024`
	 */
	height?: number;
	/**
	 * Longitude of the map centre, in degrees.
	 * @defaultValue the longitude of the style's `center`, else `0`
	 */
	lon?: number;
	/**
	 * Latitude of the map centre, in degrees.
	 * @defaultValue the latitude of the style's `center`, else `0`
	 */
	lat?: number;
	/**
	 * Zoom level, as in MapLibre: each step doubles the scale. Fractional values are
	 * allowed.
	 * @defaultValue the style's `zoom`, else `2`
	 */
	zoom?: number;
	/**
	 * The compass direction that is up, in degrees, as in MapLibre: `90` puts east at the
	 * top. The map turns around the image's center; labels stay upright.
	 * @defaultValue the style's `bearing`, else `0`
	 */
	bearing?: number;
	/**
	 * Space around the map's center, in pixels, as MapLibre's `padding`: the center (`lon`,
	 * `lat`) sits in the middle of the area inside it, e.g. to keep it clear of a panel laid
	 * over the image. A number applies to all sides.
	 * @defaultValue `0`
	 */
	padding?: number | Padding;
}

/**
 * The center and zoom of a view, with defaults applied: as in MapLibre GL JS, the style's
 * own `center` and `zoom` where the view does not set them.
 */
function viewCenter(
	style: StyleSpecification,
	view: ViewOptions,
): { center: [number, number]; zoom: number; bearing: number; padding: Padding } {
	const [styleLon, styleLat] = Array.isArray(style.center) ? style.center : [];
	return {
		center: [view.lon ?? finiteOr(styleLon, 0), view.lat ?? finiteOr(styleLat, 0)],
		zoom: view.zoom ?? finiteOr(style.zoom, 2),
		bearing: view.bearing ?? finiteOr(style.bearing, 0),
		padding:
			typeof view.padding === 'number'
				? { top: view.padding, right: view.padding, bottom: view.padding, left: view.padding }
				: (view.padding ?? {}),
	};
}

function finiteOr(value: unknown, fallback: number): number {
	return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The projection of a view: shared by rendering and {@link SVGMapRenderer.project}. */
function projectionOf(
	style: StyleSpecification,
	width: number,
	height: number,
	view: ViewOptions,
): Projection {
	return Projection.fromStyle({
		width,
		height,
		...viewCenter(style, view),
		projection: style.projection,
	});
}

/**
 * The image size of a view, with defaults applied.
 * @throws If `width` or `height` is not positive.
 */
export function viewSize(view: ViewOptions): { width: number; height: number } {
	const width = view.width ?? 1024;
	const height = view.height ?? 1024;
	if (width <= 0) throw new Error('width must be positive');
	if (height <= 0) throw new Error('height must be positive');
	return { width, height };
}

/**
 * Renders many views of one MapLibre style as SVG.
 *
 * Does the work that depends only on the style once, when constructed or on the first
 * render, instead of on every call as {@link renderToSVG} does: the style is parsed once,
 * and the sprite (the icons, needed with `labels`) and the glyphs are fetched once. Tiles are kept
 * too (up to {@link SVGMapRendererOptions.tileCacheSize}), so overlapping views share
 * them. Use it to render a batch of views, e.g. thumbnails or a series of map sections.
 *
 * The style is read when the instance is created and is expected not to change
 * afterwards; to render a changed style, create a new instance. Renders may run
 * concurrently.
 *
 * @example Render several views of one style
 * ```ts
 * import { SVGMapRenderer } from '@versatiles/svg-renderer';
 *
 * const map = new SVGMapRenderer({ style });
 *
 * const berlin = await map.renderSVG({ lon: 13.4, lat: 52.52, zoom: 12 });
 * const potsdam = await map.renderSVG({ lon: 13.06, lat: 52.4, zoom: 12 });
 * ```
 */
export class SVGMapRenderer {
	readonly #style: StyleSpecification;
	readonly #labels: LabelMode;
	readonly #strict: boolean;
	/** What renders share besides the loaders, which each render wraps (see `draw`). */
	readonly #context: Pick<RenderContext, 'layers' | 'outlines'>;
	readonly #tiles: TileCache;
	readonly #pmtiles: PMTilesProtocol;
	readonly #fetch: FetchFunction;
	/** The sprite, with the messages for what could not be loaded of it. */
	#sprite: Promise<{ atlas: SpriteAtlas; failures: string[] }> | undefined;
	/** The images of {@link SVGMapRendererOptions.images}, encoded on first use. */
	readonly #imageList: readonly StyleImage[];
	#images: SpriteAtlas | undefined;
	/** The resolved sources, with the messages for documents that could not be loaded. */
	#sources: Promise<{ sources: StyleSpecification['sources']; failures: string[] }> | undefined;
	readonly #glyphRanges = new Map<string, Promise<GlyphRange | undefined>>();
	readonly #onWarning: (message: string) => void;
	readonly #warned = new Set<string>();

	/**
	 * @param options - The style, whether to draw labels, the tile cache size, how to load
	 *   tiles and sprites, and where to report unsupported parts of the style.
	 * @throws If `tileCacheSize` is negative or not a number.
	 */
	public constructor(options: SVGMapRendererOptions) {
		this.#style = options.style;
		this.#onWarning = options.onWarning ?? ((message) => console.warn(message));
		this.#imageList = options.images ?? [];
		this.#strict = options.strict ?? false;
		let labels: LabelMode =
			// eslint-disable-next-line @typescript-eslint/no-deprecated -- still supported, mapped to `labels`
			options.labels ?? (options.renderLabels === true ? 'glyphs-text' : 'none');
		if (
			(labels === 'glyphs' || labels === 'glyphs-text') &&
			typeof options.style.glyphs !== 'string'
		) {
			this.#warn('The style has no "glyphs": labels are drawn as text.');
			labels = 'text';
		}
		this.#labels = labels;
		this.#pmtiles = new PMTilesProtocol(toFetchFunction(options.fetch));
		this.#fetch = this.#pmtiles.fetch;
		this.#tiles = new TileCache(options.tileCacheSize ?? DEFAULT_TILE_CACHE_SIZE, this.#fetch);
		this.#context = {
			layers: getLayerStyles(
				options.style.layers,
				getGlobalState(options.style, options.globalState),
			),
			outlines: createOutlineCache(),
		};
		for (const warning of checkStyle(options.style, labels !== 'none')) this.#warn(warning);
	}

	/**
	 * Renders one view of the map as SVG. The result is a single self-contained SVG
	 * document, as described on {@link renderToSVG}.
	 *
	 * @param view - Size, centre and zoom. All optional.
	 * @returns The SVG document, as a string beginning with `<svg`.
	 * @throws If `width` or `height` is not positive.
	 */
	public async renderSVG(view: ViewOptions = {}): Promise<string> {
		const renderer = await this.draw(new SVGRenderer(viewSize(view)), view);
		return renderer.getString();
	}

	/**
	 * Forgets the fetched tiles, sprite, TileJSON documents, PMTiles directories and GeoJSON data, so the next render fetches them again, e.g.
	 * after they were updated on the server, or to free their memory. Also forgets the traced
	 * glyph outlines, which are kept up to about 20 MB.
	 */
	public clearCache(): void {
		this.#tiles.clear();
		this.#pmtiles.clear();
		this.#sprite = undefined;
		this.#sources = undefined;
		this.#glyphRanges.clear();
		this.#context.outlines.clear();
	}

	/**
	 * Draws `view` onto `renderer`, which must already have the view's size.
	 * @throws {IncompleteRenderError} With `strict`, if something could not be loaded.
	 */
	protected async draw<R extends Renderer>(renderer: R, view: ViewOptions): Promise<R> {
		// What this render could not load. The caches are shared, so each render collects
		// its own failures, also from loads it shares with concurrent renders.
		const failures = new Set<string>();
		const fail = (message: string): void => {
			failures.add(message);
			this.#warn(message);
		};
		const failAll = (messages: string[]): void => {
			for (const message of messages) fail(message);
		};
		const context: RenderContext = {
			...this.#context,
			getSprite: async () => {
				const { atlas, failures: spriteFailures } = await this.#getSprite();
				failAll(spriteFailures);
				return atlas;
			},
			getSources: async () => {
				const { sources, failures: sourceFailures } = await this.#getSources();
				failAll(sourceFailures);
				return sources;
			},
			loadTile: async (url, z, x, y) => {
				const result = await this.#tiles.loadResult(url, z, x, y);
				if (result.status === 'failed') {
					fail(
						`Tiles of "${url}" could not be loaded (${result.reason}): the map has gaps where they lie.`,
					);
				}
				return result.status === 'ok' ? result.tile : null;
			},
			getGlyphRange: async (fontStack, start) => {
				const range = await this.#getGlyphRange(fontStack, start);
				// Without the style's `glyphs`, there is nothing to load (labels are drawn as text).
				if (!range && typeof this.#style.glyphs === 'string') {
					fail(
						`The glyphs ${String(start)}-${String(start + 255)} of "${fontStack}" could not be loaded: their labels are drawn as text.`,
					);
				}
				return range;
			},
		};
		const projection = projectionOf(this.#style, renderer.width, renderer.height, view);
		// The sky is only drawn as the atmosphere around the globe, and only a view that shows
		// the globe's horizon is clipped to it; a closer view is drawn like a flat map.
		if (this.#style.sky !== undefined && projection.clipCircle !== undefined) {
			this.#warn('The style property "sky" is not supported: the globe has no atmosphere.');
		}
		const result = await drawMap(
			{
				renderer,
				style: this.#style,
				view: viewCenter(this.#style, view),
				labels: this.#labels,
				projection,
			},
			context,
		);
		if (this.#strict && failures.size > 0) throw new IncompleteRenderError([...failures]);
		return result;
	}

	/**
	 * Where a coordinate lands in the image of `view`: its position in the units of
	 * `width` and `height`, the same in the SVG and on the canvas of `renderCanvas`. Use
	 * it to place your own drawing on the map.
	 *
	 * On the globe, a coordinate on its far side is hidden; then this returns `undefined`.
	 * A position outside the image is returned as is, so it can lie beyond `width` and
	 * `height`, or be negative. The map ends at about ±85.05° latitude, as in MapLibre: a
	 * latitude beyond that, up to the poles, gives the position of the map's edge.
	 *
	 * @example Mark a place on a rendered canvas
	 * ```ts
	 * const view = { lon: 13.4, lat: 52.52, zoom: 12 };
	 * const canvas = await map.renderCanvas(view);
	 * const [x, y] = map.project(view, [13.3777, 52.5163])!; // Brandenburg Gate
	 * const ctx = canvas.getContext('2d');
	 * ctx.beginPath();
	 * ctx.arc(x, y, 6, 0, 2 * Math.PI);
	 * ctx.fill();
	 * ```
	 *
	 * @param view - The view the image was rendered with.
	 * @param lonLat - Longitude and latitude, in degrees.
	 * @returns `[x, y]`, or `undefined` for a point hidden on the globe, and for a
	 *   longitude or latitude that is not a finite number.
	 * @throws If `width` or `height` is not positive.
	 */
	public project(view: ViewOptions, lonLat: [number, number]): [number, number] | undefined {
		const { width, height } = viewSize(view);
		if (!lonLat.every(Number.isFinite)) return undefined;
		const projection = projectionOf(this.#style, width, height, view);
		const lat = Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, lonLat[1]));
		const mercator = new Point2D(lonLat[0], lat).getProject2Pixel();
		const onSphere = projection.toSphere(mercator.x, mercator.y);
		if (!projection.isVisible(onSphere)) return undefined;
		const { x, y } = projection.project(mercator.x, mercator.y, onSphere);
		return [x, y];
	}
	/**
	 * The opposite of {@link SVGMapRenderer.project}: the coordinate shown at a position in
	 * the image of `view`, e.g. where a user clicked on it.
	 *
	 * Where the image shows no map — next to the globe, or beyond the poles of the mercator
	 * map (about ±85°) — this returns `undefined`. The longitude is between -180 and 180.
	 *
	 * @param view - The view the image was rendered with.
	 * @param xy - A position in the units of `width` and `height`.
	 * @returns `[lon, lat]` in degrees, or `undefined` where there is no map, and for a
	 *   position that is not a finite number.
	 * @throws If `width` or `height` is not positive.
	 */
	public unproject(view: ViewOptions, xy: [number, number]): [number, number] | undefined {
		const { width, height } = viewSize(view);
		if (!xy.every(Number.isFinite)) return undefined;
		const mercator = projectionOf(this.#style, width, height, view).unproject(xy[0], xy[1]);
		return mercator && mercatorToLonLat(mercator[0], mercator[1]);
	}

	/**
	 * Fetches the sprite once and shares it between renders, including concurrent first
	 * ones. A sprite that failed to load is fetched again by the next render.
	 */
	#getSprite(): Promise<{ atlas: SpriteAtlas; failures: string[] }> {
		if (this.#sprite) return this.#sprite;
		const sprite = loadSprite(this.#style, this.#fetch).then(({ atlas, complete, failures }) => {
			if (!complete && this.#sprite === sprite) this.#sprite = undefined;
			this.#images ??= imageAtlas(this.#imageList, (message) => this.#warn(message));
			return {
				atlas: withImages(atlas, this.#images, (message) => this.#warn(message)),
				failures: failures.map(
					({ url, reason }) =>
						`The sprite "${url}" could not be loaded (${reason}): its icons and patterns are not drawn.`,
				),
			};
		});
		this.#sprite = sprite;
		return sprite;
	}

	/**
	 * Fetches the TileJSON documents and GeoJSON data of the style's sources once and shares them between
	 * renders, like the sprite. If one failed to load, the next
	 * render fetches them again.
	 */
	#getSources(): Promise<{ sources: StyleSpecification['sources']; failures: string[] }> {
		if (this.#sources) return this.#sources;
		const sources = resolveSources(this.#style.sources, this.#fetch).then((result) => {
			if (!result.complete && this.#sources === sources) this.#sources = undefined;
			for (const warning of checkSources(result.sources)) this.#warn(warning);
			const failures = result.failed.flatMap(
				(name) => unloadedSourceWarning(name, result.sources[name]!) ?? [],
			);
			return { sources: result.sources, failures };
		});
		this.#sources = sources;
		return sources;
	}

	/**
	 * Loads a range of glyphs once and shares it between renders. A range that could not be
	 * loaded is loaded again by the next render.
	 */
	#getGlyphRange(fontStack: string, start: number): Promise<GlyphRange | undefined> {
		const template = this.#style.glyphs;
		if (typeof template !== 'string') return Promise.resolve(undefined);
		const key = `${fontStack}\0${String(start)}`;
		let range = this.#glyphRanges.get(key);
		if (!range) {
			range = loadGlyphRange(template, fontStack, start, this.#fetch).then((glyphs) => {
				if (!glyphs) this.#glyphRanges.delete(key);
				return glyphs;
			});
			this.#glyphRanges.set(key, range);
		}
		return range;
	}

	/** Reports `message` through `onWarning`, unless it was reported before. */
	#warn(message: string): void {
		if (this.#warned.has(message)) return;
		this.#warned.add(message);
		this.#onWarning(message);
	}
}
