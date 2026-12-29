import { describe, expect, test, vi } from 'vitest';
import type { StyleSpecification } from '@maplibre/maplibre-gl-style-spec';
import { SVGMapRenderer } from './map_renderer.js';

const SKY_WARNING = 'The style property "sky" is not supported: the globe has no atmosphere.';

function style(projection?: StyleSpecification['projection']): StyleSpecification {
	return {
		version: 8,
		sources: {},
		layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#fff' } }],
		sky: { 'sky-color': '#88c' },
		...(projection ? { projection } : {}),
	};
}

describe('sky warning on the globe (#74)', () => {
	test('does not warn when the globe edge is outside the view', async () => {
		const onWarning = vi.fn();
		const map = new SVGMapRenderer({ style: style({ type: 'globe' }), onWarning });
		await map.renderSVG({ width: 400, height: 300, lon: 4.893, lat: 52.372, zoom: 14 });
		expect(onWarning.mock.calls.map((call: unknown[]) => String(call[0]))).not.toContain(
			SKY_WARNING,
		);
	});

	test('warns when the view shows the globe and its horizon', async () => {
		const onWarning = vi.fn();
		const map = new SVGMapRenderer({ style: style({ type: 'globe' }), onWarning });
		await map.renderSVG({ width: 400, height: 300, lon: 0, lat: 0, zoom: 1 });
		expect(onWarning.mock.calls.map((call: unknown[]) => String(call[0]))).toContain(SKY_WARNING);
	});

	test('does not warn for a mercator style with a sky', async () => {
		const onWarning = vi.fn();
		const map = new SVGMapRenderer({ style: style(), onWarning });
		await map.renderSVG({ width: 400, height: 300, lon: 0, lat: 0, zoom: 1 });
		expect(onWarning.mock.calls.map((call: unknown[]) => String(call[0]))).not.toContain(
			SKY_WARNING,
		);
	});
});
