import { describe, expect, test } from 'vitest';
import type { GlyphOutline } from '../types.js';
import { createOutlineCache } from './context.js';

const outline = (key: string, points: number): GlyphOutline => ({
	key,
	rings: [Array.from({ length: points }, (_, i): [number, number] => [i, 0])],
	advance: 0.5,
});

describe('createOutlineCache', () => {
	test('measures outlines by their points, plus one each', () => {
		const cache = createOutlineCache(100);
		cache.getOrCreate('a', () => outline('a', 10));
		cache.getOrCreate('space', () => ({ key: 'space', rings: [], advance: 0.25 }));
		expect(cache.size).toBe(12);
	});

	test('stays within its points however many halo edges are traced', () => {
		const cache = createOutlineCache(1000);
		// As at fractional zooms: a new halo edge, so a new key, for every render.
		for (let i = 0; i < 10_000; i++) {
			const key = `Noto Sans\0${String(65 + (i % 26))}\0halo ${String(i / 10)}`;
			cache.getOrCreate(key, () => outline(key, 40));
		}
		expect(cache.size).toBeLessThanOrEqual(1000);
		expect(cache.count).toBe(24);
	});
});
