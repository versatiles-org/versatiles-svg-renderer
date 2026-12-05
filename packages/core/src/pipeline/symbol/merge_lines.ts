/**
 * Lines with the same text joined where they meet, as MapLibre GL JS joins them before it
 * places labels along lines (`merge_lines.ts`): a street split into several ways, such as
 * the arcs of a roundabout, is then one line that a label fits on.
 */
import { Feature, type Point2D } from '../../geo/index.js';

/** A run of a line's points, and the run joined after it. */
interface Chunk {
	points: Point2D[];
	/** Whether the run starts on its tile's border (see `Feature.lineContinued`). */
	continued: boolean;
	next: Chunk | undefined;
}

/** One line of a feature, and the lines joined to it. */
interface MergedLine {
	feature: Feature;
	first: Chunk;
	last: Chunk;
}

/** Each feature's lines, in order. A line joined into another is taken out of its feature. */
type FeatureLines = Map<Feature, Set<MergedLine>>;

/**
 * `features` with their lines joined to other lines with the same text (`textOf`) in the same
 * tile, where one ends at the point the other starts, as MapLibre does: every line of a
 * MultiLineString, also to another line of the same feature, but only end to start, never
 * reversed. Each joined line stays where the line it was joined to was, and a feature whose
 * lines were all joined into others is left out.
 */
export function mergeLines(features: Feature[], textOf: (feature: Feature) => string): Feature[] {
	const leftIndex = new Map<string, MergedLine>();
	const rightIndex = new Map<string, MergedLine>();
	const output: FeatureLines = new Map();
	const keyOf = (feature: Feature, text: string, point: Point2D): string =>
		`${feature.tile ?? ''}\0${text}\0${String(point.x)},${String(point.y)}`;

	for (const feature of features) {
		const lines = new Set(feature.geometry.map((points, index) => lineOf(feature, points, index)));
		output.set(feature, lines);
		const text = textOf(feature);
		if (!text) continue;

		for (const line of lines) {
			const points = line.first.points;
			if (points.length === 0) continue;
			const leftKey = keyOf(feature, text, points[0]!);
			const rightKey = keyOf(feature, text, points[points.length - 1]!);
			const before = rightIndex.get(leftKey);
			const after = leftIndex.get(rightKey);
			if (before !== undefined && after !== undefined && before !== after) {
				// Between two lines: joins all three.
				const right = mergeFromLeft(output, leftIndex, leftKey, rightKey, line);
				const left = mergeFromRight(output, rightIndex, leftKey, rightKey, right);
				leftIndex.delete(leftKey);
				rightIndex.delete(rightKey);
				const end = left.last.points[left.last.points.length - 1]!;
				rightIndex.set(keyOf(feature, text, end), left);
			} else if (before !== undefined) {
				mergeFromRight(output, rightIndex, leftKey, rightKey, line);
			} else if (after !== undefined) {
				mergeFromLeft(output, leftIndex, leftKey, rightKey, line);
			} else {
				leftIndex.set(leftKey, line);
				rightIndex.set(rightKey, line);
			}
		}
	}

	const result: Feature[] = [];
	for (const [feature, set] of output) {
		const lines = [...set];
		if (lines.length === feature.geometry.length && lines.every((line) => !line.first.next)) {
			result.push(feature);
			continue;
		}
		result.push(
			new Feature({
				type: feature.type,
				id: feature.id,
				properties: feature.properties,
				patterns: feature.patterns,
				geometry: lines.map(joinChunks),
				lineContinued: feature.lineContinued && lines.map((line) => line.first.continued),
				tile: feature.tile,
			}),
		);
	}
	return result;
}

function lineOf(feature: Feature, points: Point2D[], index: number): MergedLine {
	const chunk: Chunk = {
		points,
		continued: feature.lineContinued?.[index] ?? false,
		next: undefined,
	};
	return { feature, first: chunk, last: chunk };
}

/** The points of all of a line's chunks, each shared point once. */
function joinChunks(line: MergedLine): Point2D[] {
	if (!line.first.next) return line.first.points;
	const points = [...line.first.points];
	for (let chunk: Chunk | undefined = line.first.next; chunk; chunk = chunk.next)
		points.push(...chunk.points.slice(1));
	return points;
}

/** Takes `line` out of its feature, as it was joined into another line. */
function removeLine(output: FeatureLines, line: MergedLine): void {
	const lines = output.get(line.feature)!;
	lines.delete(line);
	if (lines.size === 0) output.delete(line.feature);
}

/** Appends `line` to the line that ends where it starts, and returns that line. */
function mergeFromRight(
	output: FeatureLines,
	rightIndex: Map<string, MergedLine>,
	leftKey: string,
	rightKey: string,
	line: MergedLine,
): MergedLine {
	const target = rightIndex.get(leftKey)!;
	rightIndex.delete(leftKey);
	rightIndex.set(rightKey, target);
	target.last.next = line.first;
	target.last = line.last;
	removeLine(output, line);
	return target;
}

/** Prepends `line` to the line that starts where it ends, and returns that line. */
function mergeFromLeft(
	output: FeatureLines,
	leftIndex: Map<string, MergedLine>,
	leftKey: string,
	rightKey: string,
	line: MergedLine,
): MergedLine {
	const target = leftIndex.get(rightKey)!;
	leftIndex.delete(rightKey);
	leftIndex.set(leftKey, target);
	line.last.next = target.first;
	target.first = line.first;
	removeLine(output, line);
	return target;
}
