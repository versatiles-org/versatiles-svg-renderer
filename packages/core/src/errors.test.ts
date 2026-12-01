import { describe, expect, test } from 'vitest';
import { IncompleteRenderError } from './errors.js';

describe('IncompleteRenderError', () => {
	test('lists every failure in its message, and keeps them', () => {
		const error = new IncompleteRenderError(['a failed', 'b failed']);
		expect(error).toBeInstanceOf(Error);
		expect(error.name).toBe('IncompleteRenderError');
		expect(error.message).toBe(
			'The map is incomplete: 2 parts could not be loaded.\n- a failed\n- b failed',
		);
		expect(error.failures).toEqual(['a failed', 'b failed']);
	});
});
