import { describe, expect, test } from 'vitest';
import { Feature, Point2D } from '../../geo/index.js';
import { mergeLines } from './merge_lines.js';

/** A street: one line, or several, named `name`, in `tile`. */
const street = (
	name: string,
	lines: [number, number][][],
	options: { tile?: string; lineContinued?: boolean[] } = {},
) =>
	new Feature({
		type: 'LineString',
		properties: { name },
		geometry: lines.map((line) => line.map(([x, y]) => new Point2D(x, y))),
		...options,
	});

const textOf = (feature: Feature) => feature.properties.name as string;
const coordinates = (features: Feature[]) =>
	features.map((feature) => feature.geometry.map((line) => line.map(({ x, y }) => [x, y])));

describe('mergeLines', () => {
	test('joins a line to the one ending where it starts, with the same text', () => {
		const merged = mergeLines(
			[
				street('A', [
					[
						[0, 0],
						[10, 0],
					],
				]),
				street('A', [
					[
						[10, 0],
						[20, 0],
					],
				]),
			],
			textOf,
		);
		expect(coordinates(merged)).toEqual([
			[
				[
					[0, 0],
					[10, 0],
					[20, 0],
				],
			],
		]);
	});

	test('joins a line before the one starting where it ends', () => {
		const merged = mergeLines(
			[
				street('A', [
					[
						[10, 0],
						[20, 0],
					],
				]),
				street('A', [
					[
						[0, 0],
						[10, 0],
					],
				]),
			],
			textOf,
		);
		expect(coordinates(merged)).toEqual([
			[
				[
					[0, 0],
					[10, 0],
					[20, 0],
				],
			],
		]);
	});

	test('joins three parts, the middle one last, to one line where the first was', () => {
		const a: [number, number][] = [
			[0, 0],
			[10, 0],
		];
		const b: [number, number][] = [
			[10, 0],
			[10, 10],
		];
		const c: [number, number][] = [
			[10, 10],
			[20, 10],
		];
		const merged = mergeLines([street('A', [a]), street('A', [c]), street('A', [b])], textOf);
		expect(coordinates(merged)).toEqual([
			[
				[
					[0, 0],
					[10, 0],
					[10, 10],
					[20, 10],
				],
			],
		]);
	});

	test('closes a ring, starting where its part joined at the front starts', () => {
		const a: [number, number][] = [
			[0, 0],
			[10, 0],
		];
		const b: [number, number][] = [
			[10, 0],
			[10, 10],
		];
		const c: [number, number][] = [
			[10, 10],
			[0, 0],
		];
		// "c" joins in front of "a", "b" then closes the ring behind it: as MapLibre joins them.
		const merged = mergeLines([street('A', [a]), street('A', [c]), street('A', [b])], textOf);
		expect(coordinates(merged)).toEqual([
			[
				[
					[10, 10],
					[0, 0],
					[10, 0],
					[10, 10],
				],
			],
		]);
	});

	test('does not join lines with other texts, in other tiles, or running the other way', () => {
		const lines = (name: string, tile?: string) => [
			street(
				name,
				[
					[
						[0, 0],
						[10, 0],
					],
				],
				{ tile },
			),
		];
		const second = [
			[
				[10, 0],
				[20, 0],
			],
		] as [number, number][][];
		expect(mergeLines([...lines('A'), street('B', second)], textOf)).toHaveLength(2);
		expect(
			mergeLines([...lines('A', '1/0/0'), street('A', second, { tile: '1/0/1' })], textOf),
		).toHaveLength(2);
		const reversed = street('A', [
			[
				[20, 0],
				[10, 0],
			],
		]);
		expect(mergeLines([...lines('A'), reversed], textOf)).toHaveLength(2);
		// Without text, nothing is joined.
		expect(mergeLines([...lines(''), street('', second)], textOf)).toHaveLength(2);
	});

	describe('MultiLineStrings, as MapLibre GL JS 6.21 joins them', () => {
		/** A line along the x axis through `xs`. */
		const along = (...xs: number[]): [number, number][] => xs.map((x) => [x, 0]);

		test('keeps the other lines of a feature appended to another', () => {
			const merged = mergeLines(
				[street('A', [along(0, 1), along(10, 11)]), street('A', [along(1, 2), along(20, 21)])],
				textOf,
			);
			expect(coordinates(merged)).toEqual([[along(0, 1, 2), along(10, 11)], [along(20, 21)]]);
		});

		test('keeps the other lines of a feature prepended to another', () => {
			const merged = mergeLines(
				[street('A', [along(1, 2), along(10, 11)]), street('A', [along(0, 1), along(20, 21)])],
				textOf,
			);
			expect(coordinates(merged)).toEqual([[along(0, 1, 2), along(10, 11)], [along(20, 21)]]);
		});

		test('keeps the other lines of a feature joining two others', () => {
			const merged = mergeLines(
				[
					street('A', [along(0, 1), along(10, 11)]),
					street('A', [along(2, 3), along(20, 21)]),
					street('A', [along(1, 2), along(30, 31)]),
				],
				textOf,
			);
			expect(coordinates(merged)).toEqual([
				[along(0, 1, 2, 3), along(10, 11)],
				[along(20, 21)],
				[along(30, 31)],
			]);
		});

		test('joins lines other than the first', () => {
			const merged = mergeLines(
				[street('A', [along(0, 1), along(10, 11)]), street('A', [along(11, 12), along(20, 21)])],
				textOf,
			);
			expect(coordinates(merged)).toEqual([[along(0, 1), along(10, 11, 12)], [along(20, 21)]]);
		});

		test('joins the lines of one feature', () => {
			const merged = mergeLines([street('A', [along(0, 1), along(2, 3), along(1, 2)])], textOf);
			expect(coordinates(merged)).toEqual([[along(0, 1, 2, 3)]]);
		});

		test('keeps whether each joined line goes on from the next tile', () => {
			const merged = mergeLines(
				[
					street('A', [along(0, 10), along(50, 60)], { lineContinued: [true, false] }),
					street('A', [along(60, 70)], { lineContinued: [false] }),
					street('A', [along(10, 20)], { lineContinued: [false] }),
				],
				textOf,
			);
			expect(coordinates(merged)).toEqual([[along(0, 10, 20), along(50, 60, 70)]]);
			expect(merged[0]!.lineContinued).toEqual([true, false]);
		});

		test('leaves features without joined lines as they are, and keeps empty ones', () => {
			const lone = street('A', [along(0, 1), along(10, 11)]);
			const empty = street('A', []);
			expect(mergeLines([lone, empty], textOf)).toEqual([lone, empty]);
			expect(mergeLines([lone, empty], textOf)[0]).toBe(lone);
		});
	});
});
