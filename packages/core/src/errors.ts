/**
 * Thrown by a render with `strict: true` whose map is incomplete, because something it
 * needed could not be loaded: tiles, the sprite, glyphs, a TileJSON document or GeoJSON data.
 * The render ran to the end, so `failures` lists everything that failed, each as the
 * message also reported through `onWarning`.
 */
export class IncompleteRenderError extends Error {
	/** What could not be loaded, one message each. */
	public readonly failures: readonly string[];

	public constructor(failures: readonly string[]) {
		super(
			`The map is incomplete: ${failures.length === 1 ? 'one part' : `${String(failures.length)} parts`} could not be loaded.\n${failures.map((failure) => `- ${failure}`).join('\n')}`,
		);
		this.name = 'IncompleteRenderError';
		this.failures = failures;
	}
}
