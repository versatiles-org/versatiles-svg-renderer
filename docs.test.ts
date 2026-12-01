/**
 * The API documentation is generated from `docs.ts`, which re-exports the packages' APIs by
 * hand. This test keeps it complete: whatever a package exports, the documentation shows.
 */
import { resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, test } from 'vitest';

const ROOT = import.meta.dirname;
const PACKAGES = ['svg-renderer', 'png-renderer', 'maplibre-svg-export'];

/**
 * Exports that are documented elsewhere: `Canvas` is the canvas class of @napi-rs/canvas,
 * which the PNG renderer only passes on.
 */
const NOT_DOCUMENTED = new Set(['Canvas']);

/** The names each file exports, by file. */
function exportsOf(files: string[]): Map<string, string[]> {
	const program = ts.createProgram(files, {
		module: ts.ModuleKind.ESNext,
		moduleResolution: ts.ModuleResolutionKind.Bundler,
		target: ts.ScriptTarget.ES2022,
		skipLibCheck: true,
		noEmit: true,
	});
	const checker = program.getTypeChecker();
	return new Map(
		files.map((file) => {
			const source = program.getSourceFile(file);
			const symbol = source && checker.getSymbolAtLocation(source);
			if (!symbol) throw new Error(`no module: ${file}`);
			return [file, checker.getExportsOfModule(symbol).map(({ name }) => name)];
		}),
	);
}

describe('docs.ts', () => {
	test('re-exports everything the packages export', () => {
		const docs = resolve(ROOT, 'docs.ts');
		const indexes = PACKAGES.map((name) => resolve(ROOT, 'packages', name, 'src', 'index.ts'));
		const exports = exportsOf([docs, ...indexes]);
		const documented = new Set(exports.get(docs));
		const missing = indexes.flatMap((index) =>
			exports.get(index)!.filter((name) => !documented.has(name) && !NOT_DOCUMENTED.has(name)),
		);
		expect([...new Set(missing)].sort()).toEqual([]);
	});
});
