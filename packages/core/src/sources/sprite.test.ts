import { describe, expect, test, vi, beforeEach, afterEach } from 'vitest';
import { loadSprite, loadSpriteAtlas } from './sprite.js';
import type { StyleSpecification } from '@maplibre/maplibre-gl-style-spec';

function makeStyle(sprite?: string | { id: string; url: string }[]): StyleSpecification {
	return {
		version: 8,
		sources: {},
		layers: [],
		sprite: sprite,
	};
}

describe('loadSpriteAtlas', () => {
	const originalFetch = globalThis.fetch;

	beforeEach(() => {
		vi.restoreAllMocks();
	});

	afterEach(() => {
		globalThis.fetch = originalFetch;
	});

	test('returns empty atlas when no sprite defined', async () => {
		const atlas = await loadSpriteAtlas(makeStyle());
		expect(atlas.size).toBe(0);
	});

	test('loads sprite from string URL', async () => {
		const spriteJson = {
			airport: { x: 0, y: 0, width: 32, height: 32, pixelRatio: 1 },
			park: { x: 32, y: 0, width: 24, height: 24, pixelRatio: 1 },
		};
		const pngData = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

		globalThis.fetch = vi.fn().mockImplementation((url: string) => {
			if (url.endsWith('.json')) {
				return Promise.resolve({
					ok: true,
					json: () => Promise.resolve(spriteJson),
				});
			}
			if (url.endsWith('.png')) {
				return Promise.resolve({
					ok: true,
					arrayBuffer: () => Promise.resolve(pngData.buffer),
				});
			}
			return Promise.resolve({ ok: false });
		});

		const atlas = await loadSpriteAtlas(makeStyle('https://example.com/sprite'));
		expect(atlas.size).toBe(2);
		expect(atlas.has('airport')).toBe(true);
		expect(atlas.has('park')).toBe(true);

		const airport = atlas.get('airport')!;
		expect(airport.x).toBe(0);
		expect(airport.y).toBe(0);
		expect(airport.width).toBe(32);
		expect(airport.height).toBe(32);
		expect(airport.sheetDataUri).toContain('data:image/png;base64,');
	});

	test('keeps the stretch zones and content area of stretchable images', async () => {
		const spriteJson = {
			shield: {
				x: 0,
				y: 0,
				width: 20,
				height: 10,
				pixelRatio: 1,
				stretchX: [[4, 16]],
				stretchY: [[3, 7]],
				content: [2, 2, 18, 8],
				textFitWidth: 'stretchOnly',
			},
			plain: { x: 20, y: 0, width: 10, height: 10, pixelRatio: 1 },
		};
		globalThis.fetch = vi.fn().mockImplementation(() =>
			Promise.resolve({
				ok: true,
				json: () => Promise.resolve(spriteJson),
				arrayBuffer: () => Promise.resolve(new Uint8Array([0x89]).buffer),
			}),
		);

		const atlas = await loadSpriteAtlas(makeStyle('https://example.com/sprite'));
		expect(atlas.get('shield')).toMatchObject({
			stretchX: [[4, 16]],
			stretchY: [[3, 7]],
			content: [2, 2, 18, 8],
			textFitWidth: 'stretchOnly',
		});
		expect(atlas.get('shield')!.textFitHeight).toBeUndefined();
		expect(Object.keys(atlas.get('plain')!)).not.toContain('stretchX');
	});

	test('loads sprite from array format with prefix', async () => {
		const spriteJson = {
			icon1: { x: 0, y: 0, width: 16, height: 16, pixelRatio: 2 },
		};
		const pngData = new Uint8Array([0x89]);

		globalThis.fetch = vi.fn().mockImplementation(() =>
			Promise.resolve({
				ok: true,
				json: () => Promise.resolve(spriteJson),
				arrayBuffer: () => Promise.resolve(pngData.buffer),
			}),
		);

		const atlas = await loadSpriteAtlas(
			makeStyle([{ id: 'custom', url: 'https://example.com/custom' }]),
		);
		expect(atlas.size).toBe(1);
		expect(atlas.has('custom:icon1')).toBe(true);
	});

	test('default id does not add prefix', async () => {
		const spriteJson = {
			icon1: { x: 0, y: 0, width: 16, height: 16, pixelRatio: 1 },
		};
		const pngData = new Uint8Array([0x89]);

		globalThis.fetch = vi.fn().mockImplementation(() =>
			Promise.resolve({
				ok: true,
				json: () => Promise.resolve(spriteJson),
				arrayBuffer: () => Promise.resolve(pngData.buffer),
			}),
		);

		const atlas = await loadSpriteAtlas(
			makeStyle([{ id: 'default', url: 'https://example.com/sprite' }]),
		);
		expect(atlas.has('icon1')).toBe(true);
		expect(atlas.has('default:icon1')).toBe(false);
	});

	test('handles fetch failure gracefully', async () => {
		globalThis.fetch = vi.fn().mockRejectedValue(new Error('network error'));

		const atlas = await loadSpriteAtlas(makeStyle('https://example.com/sprite'));
		expect(atlas.size).toBe(0);
	});

	test('handles non-ok response gracefully', async () => {
		globalThis.fetch = vi.fn().mockResolvedValue({ ok: false });

		const atlas = await loadSpriteAtlas(makeStyle('https://example.com/sprite'));
		expect(atlas.size).toBe(0);
	});

	test('defaults pixelRatio to 1 when missing', async () => {
		const spriteJson = {
			icon: { x: 0, y: 0, width: 16, height: 16 },
		};
		const pngData = new Uint8Array([0x89]);

		globalThis.fetch = vi.fn().mockImplementation(() =>
			Promise.resolve({
				ok: true,
				json: () => Promise.resolve(spriteJson),
				arrayBuffer: () => Promise.resolve(pngData.buffer),
			}),
		);

		const atlas = await loadSpriteAtlas(makeStyle('https://example.com/sprite'));
		expect(atlas.get('icon')!.pixelRatio).toBe(1);
	});
});

function urlOf(input: RequestInfo | URL): string {
	return input instanceof Request ? input.url : input.toString();
}

describe('loadSprite', () => {
	const originalFetch = globalThis.fetch;

	afterEach(() => {
		globalThis.fetch = originalFetch;
	});

	test('is complete without a sprite', async () => {
		expect((await loadSprite(makeStyle())).complete).toBe(true);
	});

	test('is complete when every sprite loaded', async () => {
		globalThis.fetch = vi.fn().mockResolvedValue({
			ok: true,
			json: () => Promise.resolve({ icon: { x: 0, y: 0, width: 16, height: 16 } }),
			arrayBuffer: () => Promise.resolve(new Uint8Array([0x89]).buffer),
		});
		const { atlas, complete } = await loadSprite(makeStyle('https://example.com/sprite'));
		expect(atlas.has('icon')).toBe(true);
		expect(complete).toBe(true);
	});

	test('is incomplete after a network error, and says why', async () => {
		globalThis.fetch = vi.fn().mockRejectedValue(new Error('network error'));
		const { complete, failures } = await loadSprite(makeStyle('https://example.com/sprite'));
		expect(complete).toBe(false);
		expect(failures).toEqual([{ url: 'https://example.com/sprite', reason: 'network error' }]);
	});

	test('is incomplete after a non-ok response, and reports the 1x status', async () => {
		globalThis.fetch = vi.fn((url: RequestInfo | URL) =>
			Promise.resolve(new Response(null, { status: urlOf(url).includes('@2x') ? 404 : 503 })),
		);
		const { complete, failures } = await loadSprite(makeStyle('https://example.com/sprite'));
		expect(complete).toBe(false);
		expect(failures).toEqual([{ url: 'https://example.com/sprite', reason: 'HTTP 503' }]);
	});

	test('reports nothing when only the @2x sprite is missing', async () => {
		globalThis.fetch = vi.fn((url: RequestInfo | URL) => {
			const path = urlOf(url);
			if (path.includes('@2x')) return Promise.resolve(new Response(null, { status: 404 }));
			return Promise.resolve(
				new Response(
					path.endsWith('.json')
						? JSON.stringify({ icon: { x: 0, y: 0, width: 16, height: 16 } })
						: new Uint8Array([0x89]),
				),
			);
		});
		const { complete, failures } = await loadSprite(makeStyle('https://example.com/sprite'));
		expect(complete).toBe(true);
		expect(failures).toEqual([]);
	});
});
