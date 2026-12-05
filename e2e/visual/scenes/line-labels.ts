/**
 * Labels along lines where MapLibre places them by more than the line itself, one case per
 * cell: it joins the ways of a street that meet end to start (`merge_lines.ts`), labels two
 * carriageways of one street once (`anchorIsTooClose`), spaces labels by their size at zoom 18
 * (`getAnchors`), and tests them for collisions by circles along them (`placeCollisionCircles`).
 *
 * | split way, joined          | roundabout of four arcs   | split way, one reversed   |
 * | three parts out of order   | text-size by zoom         | two carriageways          |
 * | diagonal streets, circles  | faded by text-opacity     | MultiLineString parts     |
 *
 * Each line lies on one side of 0°, a tile border at zoom 12, where MapLibre would place a
 * label on each tile's part of the line.
 */
import type { StyleSpecification } from '@maplibre/maplibre-gl-style-spec';
import { collection, feature, gridStyle, type Cell } from './grid.js';

type Line = [number, number][];

/** Whether `line` is a list of lines, one MultiLineString, rather than one line. */
const isMulti = (line: Line | Line[]): line is Line[] => Array.isArray(line[0]?.[0]);

/**
 * Lines, each a feature of its own, labelled `text` along them. A list of lines is one feature,
 * a MultiLineString.
 */
function lineCell(options: {
	id: string;
	title: string;
	text: string;
	lines: (x: number, y: number) => (Line | Line[])[];
	layout?: Record<string, unknown>;
	paint?: Record<string, unknown>;
	/** Adds to or replaces the paint of the lines. */
	linePaint?: Record<string, unknown>;
}): Cell {
	const { id, title, text, lines, layout = {}, paint = {}, linePaint = {} } = options;
	return {
		title,
		build: (x, y) => ({
			sources: {
				[id]: collection(
					lines(x, y).map((coordinates) =>
						feature(
							isMulti(coordinates)
								? { type: 'MultiLineString', coordinates }
								: { type: 'LineString', coordinates },
						),
					),
				),
			},
			layers: [
				{
					id: `${id}-line`,
					type: 'line',
					source: id,
					paint: { 'line-color': '#bbbbbb', 'line-width': 2, ...linePaint },
				},
				{
					id,
					type: 'symbol',
					source: id,
					layout: {
						'text-field': text,
						'text-font': ['noto_sans_regular'],
						'text-size': 20,
						'text-allow-overlap': true,
						'symbol-placement': 'line',
						...layout,
					},
					paint: {
						'text-color': '#000000',
						'text-halo-color': '#ffcc00',
						'text-halo-width': 2,
						...paint,
					},
				},
			],
		}),
	};
}

/** A straight line from `[x0, y]` to `[x1, y]` cut into `parts` lines end to start. */
function split(x0: number, x1: number, y: number, parts: number): Line[] {
	const xs = Array.from({ length: parts + 1 }, (_, i) => x0 + ((x1 - x0) * i) / parts);
	return xs.slice(1).map((x, i): Line => [
		[xs[i]!, y],
		[x, y],
	]);
}

/** A circle around `[x, y]`, cut into four arcs end to start, which share their ends. */
function roundabout(x: number, y: number, radius: number): Line[] {
	const points = Array.from({ length: 32 }, (_, i): [number, number] => {
		const angle = (i / 32) * 2 * Math.PI;
		return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
	});
	points.push(points[0]!);
	return [0, 8, 16, 24].map((start) => points.slice(start, start + 9));
}

/** The scene's cells, row by row. */
export const cells: Cell[] = [
	// Each half is too short for the label; joined, they fit it once.
	lineCell({
		id: 'line-joined',
		title: 'split way, joined',
		text: 'Joined Street',
		lines: (x, y) => split(x - 0.015, x + 0.015, y, 2),
	}),
	lineCell({
		id: 'line-roundabout',
		title: 'roundabout of four arcs',
		text: 'Ring Road',
		lines: (x, y) => roundabout(x + 0.011, y, 0.008),
		layout: { 'text-size': 16 },
	}),
	// One half runs the other way: MapLibre joins end to start only, so no label fits.
	lineCell({
		id: 'line-reversed',
		title: 'split way, one reversed',
		text: 'Joined Street',
		lines: (x, y) => {
			const [first, second] = split(x - 0.015, x + 0.015, y, 2);
			return [first!, [...second!].reverse()];
		},
	}),
	// The middle part comes last: it joins the two others.
	lineCell({
		id: 'line-three',
		title: 'three parts out of order',
		text: 'Joined Street',
		lines: (x, y) => {
			const [a, b, c] = split(x - 0.015, x + 0.015, y + 0.008, 3);
			return [a!, c!, b!];
		},
	}),
	// 12 px now, 36 px at zoom 18: spaced and fitted as 36 px, so in the middle of the line.
	lineCell({
		id: 'line-size-by-zoom',
		title: 'text-size by zoom',
		text: 'Main',
		lines: (x, y) => [
			[
				[x + 0.001, y + 0.008],
				[x + 0.021, y + 0.008],
			],
		],
		layout: { 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 12, 18, 36] },
	}),
	// The labels of the second, 7 px from the first, are too close to the first's.
	lineCell({
		id: 'line-carriageways',
		title: 'two carriageways',
		text: 'Twin Street',
		lines: (x, y) => [
			[
				[x - 0.02, y + 0.008],
				[x + 0.02, y + 0.008],
			],
			[
				[x - 0.02, y + 0.0092],
				[x + 0.02, y + 0.0092],
			],
		],
		layout: { 'text-size': 14 },
	}),
	// Two diagonal streets 30 px apart, each label in its layer and blocking the other's way:
	// MapLibre tests them by circles 14 px in radius along them, which leave room for both,
	// where the boxes around each turned glyph would reach 20 px to either side.
	{
		title: 'diagonal streets, circles',
		build: (x, y) => {
			const diagonal = (id: string, text: string, shift: number) =>
				lineCell({
					id,
					title: id,
					text,
					lines: () => [
						[
							[x - 0.012 + shift, y - 0.012],
							[x + 0.012 + shift, y + 0.012],
						],
					],
					layout: { 'text-allow-overlap': false },
				}).build(x, y);
			const upper = diagonal('line-diagonal-upper', 'Upper Street', 0);
			const lower = diagonal('line-diagonal-lower', 'Lower Street', 0.00726);
			return {
				sources: { ...upper.sources, ...lower.sources },
				layers: [...upper.layers, ...lower.layers],
			};
		},
	},
	// Faded, its halo shows through the text, as MapLibre fades each; not the line below it.
	lineCell({
		id: 'line-faded',
		title: 'faded by text-opacity',
		text: 'Faded',
		lines: (x, y) => [
			[
				[x + 0.001, y - 0.004],
				[x + 0.021, y - 0.004],
			],
		],
		layout: { 'text-size': 24 },
		paint: { 'text-opacity': 0.5 },
		linePaint: { 'line-color': '#3366ff', 'line-width': 16 },
	}),
	// MapLibre GL JS 6.21 joins every part of a MultiLineString, and keeps the parts that were
	// not joined. "Main Street": the first part of its second feature joins the first feature,
	// and its second part, more than half the spacing away (`anchorIsTooClose`), gets a label
	// of its own. "Joined Road": the second part of a MultiLineString, after a stub, joins the
	// line after it, so the label fits. Only letters of the other cells' labels, as new ones
	// would change MapLibre's glyph atlas, and so how it draws the other labels.
	{
		title: 'MultiLineString parts',
		build: (x, y) => {
			const [left, right] = split(x - 0.02, x + 0.01, y + 0.012, 2);
			const [rest] = split(x - 0.01, x + 0.02, y - 0.012, 1);
			const kept = lineCell({
				id: 'line-multi-kept',
				title: 'line-multi-kept',
				text: 'Main Street',
				lines: () => [left!, [right!, rest!]],
			}).build(x, y);
			const [first, second] = split(x - 0.015, x + 0.015, y, 2);
			const stub: Line = [
				[x + 0.019, y - 0.002],
				[x + 0.019, y + 0.002],
			];
			const later = lineCell({
				id: 'line-multi-second',
				title: 'line-multi-second',
				text: 'Joined Road',
				lines: () => [[stub, first!], second!],
			}).build(x, y);
			return {
				sources: { ...kept.sources, ...later.sources },
				layers: [...kept.layers, ...later.layers],
			};
		},
	},
];

export function lineLabelsStyle(): StyleSpecification {
	return gridStyle(cells, {
		glyphs: 'https://tiles.versatiles.org/assets/glyphs/{fontstack}/{range}.pbf',
	});
}
