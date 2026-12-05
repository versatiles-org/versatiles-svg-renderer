[![CI status](https://img.shields.io/github/actions/workflow/status/versatiles-org/versatiles-svg-renderer/ci.yml)](https://github.com/versatiles-org/versatiles-svg-renderer/actions/workflows/ci.yml)
[![Code coverage](https://codecov.io/gh/versatiles-org/versatiles-svg-renderer/branch/main/graph/badge.svg)](https://codecov.io/gh/versatiles-org/versatiles-svg-renderer)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)

# VersaTiles SVG Renderer

Renders MapLibre styles as SVG in Node.js or the browser, and as PNG in Node.js. It also comes as a MapLibre GL JS control that exports the current map view as SVG.

> [!WARNING]
> The renderer is still experimental. It does not support every feature of MapLibre GL JS, and in some cases its maps differ from what MapLibre GL JS draws. See [MapLibre GL JS Coverage](#maplibre-gl-js-coverage) for the known gaps.

**[API documentation](https://versatiles.org/versatiles-svg-renderer/doc-typescript/)** · **[Visual comparison with MapLibre](https://versatiles.org/versatiles-svg-renderer/e2e/report.html)** · **[Plugin demo](https://versatiles.org/versatiles-svg-renderer/demo/index.html)**

![Example: rendered map view](docs/demo.svg)

[Download SVG](docs/demo.svg)

Supported layer types: background, fill, line, circle, symbol, and raster.

## Which package do I need?

| You want to …                                       | Package                                                                     | Runs in           |
| --------------------------------------------------- | --------------------------------------------------------------------------- | ----------------- |
| render maps as **SVG**                              | [`@versatiles/svg-renderer`](packages/svg-renderer/README.md)               | Node.js, browsers |
| render maps as **PNG** (and SVG)                    | [`@versatiles/png-renderer`](packages/png-renderer/README.md)               | Node.js           |
| add an **"export as SVG" button** to a MapLibre map | [`@versatiles/maplibre-svg-export`](packages/maplibre-svg-export/README.md) | browsers          |

All three share one renderer and are released together under the same version number.

### SVG, in Node.js or the browser

[![npm](https://img.shields.io/npm/v/%40versatiles%2Fsvg-renderer)](https://www.npmjs.com/package/@versatiles/svg-renderer)

```bash
npm install @versatiles/svg-renderer
```

```typescript
import { renderToSVG } from '@versatiles/svg-renderer';

const url = 'https://tiles.versatiles.org/assets/styles/colorful/style.json';
const style = await (await fetch(url)).json();
const svg = await renderToSVG({ style, lon: 13.4, lat: 52.5, zoom: 10 });
```

To render many views of one style, use `SVGMapRenderer`: it parses the style once and keeps the tiles and sprite between renders.

```typescript
import { SVGMapRenderer } from '@versatiles/svg-renderer';

const map = new SVGMapRenderer({ style });
const svg = await map.renderSVG({ lon: 13.4, lat: 52.5, zoom: 10 });
```

No native code; its only dependency is a types package. [Full documentation](packages/svg-renderer/README.md)

### PNG (and SVG), in Node.js

[![npm](https://img.shields.io/npm/v/%40versatiles%2Fpng-renderer)](https://www.npmjs.com/package/@versatiles/png-renderer)

```bash
npm install @versatiles/png-renderer
```

```typescript
import { renderToPNG } from '@versatiles/png-renderer';

const png = await renderToPNG({ style, lon: 13.4, lat: 52.5, zoom: 10 });
```

For many views of one style, `PNGMapRenderer` works like `SVGMapRenderer` and renders both PNG and SVG. Draws with [`@napi-rs/canvas`](https://www.npmjs.com/package/@napi-rs/canvas), which npm installs with it, including the native binary for your platform. [Full documentation](packages/png-renderer/README.md)

### MapLibre plugin, in the browser

[![npm](https://img.shields.io/npm/v/%40versatiles%2Fmaplibre-svg-export)](https://www.npmjs.com/package/@versatiles/maplibre-svg-export)

```html
<script src="https://cdn.jsdelivr.net/npm/@versatiles/maplibre-svg-export@2"></script>
<script>
	map.addControl(new VersaTilesSVG.SVGExportControl(), 'top-right');
</script>
```

Also available from npm for bundlers, and as a download from the [GitHub releases](https://github.com/versatiles-org/versatiles-svg-renderer/releases/latest). [Full documentation](packages/maplibre-svg-export/README.md)

## Upgrading from 1.x

Version 2.0.0 split the single package into the three above. See the [migration guide in the CHANGELOG](CHANGELOG.md#migrating-from-1x).

## E2E Visual Comparison

A visual comparison report between this renderer and MapLibre GL JS is published to GitHub Pages for each release:

[View Report](https://versatiles.org/versatiles-svg-renderer/e2e/report.html)

Every CI run also keeps the report of its commit as the `e2e-report` artifact.

## Performance

How long a warm render takes, divided into its steps: the average over the vector and satellite scenarios of the visual comparison, rendered at 1024 × 768 px by an `SVGMapRenderer` or `PNGMapRenderer` that has rendered the view before, so every cache hits. The PNG output is split by an estimate: the canvas only draws its pixels when the image is encoded.

![Average render time by step, SVG and PNG](docs/benchmark.svg)

The numbers depend on the machine, so the chart names it. `npm run bench` measures again and redraws the chart.

## Development

This repository is an npm workspace:

| Path                                                                     | What                                                                               |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| [`packages/core`](packages/core/README.md)                               | the renderer, shared by all packages (private, bundled into each, never published) |
| [`packages/svg-renderer`](packages/svg-renderer/README.md)               | `@versatiles/svg-renderer`                                                         |
| [`packages/png-renderer`](packages/png-renderer/README.md)               | `@versatiles/png-renderer`                                                         |
| [`packages/maplibre-svg-export`](packages/maplibre-svg-export/README.md) | `@versatiles/maplibre-svg-export`                                                  |
| `e2e`, `bench`, `dev`, `demo`, `scripts`                                 | end-to-end tests, benchmarks, dev server, plugin demo, build and release scripts   |

Each package's README shows its dependency graph; the plugin's also shows the composition of its browser bundle. The [graph of the whole workspace](#dependency-graph) is at the end of this README.

| Command             | Does                                                                                                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run build`     | builds every package into `packages/*/dist/`                                                                                                                                         |
| `npm test`          | unit tests                                                                                                                                                                           |
| `npm run test:pack` | packs every package and uses it from a clean project (`-- --docker` adds Linux checks)                                                                                               |
| `npm run test:e2e`  | visual comparison with MapLibre GL JS, and the plugin in a real browser                                                                                                              |
| `npm run check`     | format, lint, typecheck, build and all tests                                                                                                                                         |
| `npm run bench`     | measures warm render times, SVG and PNG, and how they divide into the steps of a render, then redraws `docs/benchmark.svg`; `-- --json <file>` saves, `-- --compare <file>` compares |
| `npm run profile`   | writes a CPU profile of one scenario to `bench/output/`, e.g. `npm run profile -- berlin-vector --case png-warm`                                                                     |
| `npm run dev`       | dev server for the plugin at <http://localhost:3000/>, rebuilding on change                                                                                                          |
| `npm run docs`      | builds, then regenerates the graphics and generated sections of the package READMEs and of this one (commit the result)                                                              |

## Releasing

All packages are released together, with one version number, by a GitHub workflow.

1. Write the commit messages for the release notes: the changelog is generated from them.
2. Run `npm run release [patch|minor|major|x.y.z]` (`vrt release` from [node-release-tool](https://github.com/versatiles-org/node-release-tool#release-workflow)) on an up-to-date `main`. Use a version like `2.1.0-rc.0` for a prerelease (published with the npm dist-tag `next`), and add `-- --dry-run` to only see what would happen. It pushes the commits origin lacks and waits for CI to pass on them, sets the version in every `package.json`, adds a section to [CHANGELOG.md](CHANGELOG.md) generated from the commit messages, then commits and pushes the tag.
3. The tag starts the [Release workflow](https://github.com/versatiles-org/versatiles-svg-renderer/actions/workflows/release.yml). It verifies the tag, builds, tests and packs everything, publishes to npm (with provenance) and creates the GitHub release with `maplibre-svg-export.tar.gz`.

If the workflow fails, fix the cause and use "Re-run failed jobs": versions already on npm are skipped. Never move or delete a release tag; fix mistakes in the next version.

<details>
<summary>One-time setup of GitHub and npm</summary>

- **npm**, for each of the three packages: _Settings → Trusted publishing → GitHub Actions_ with repository `versatiles-org/versatiles-svg-renderer`, workflow `release.yml`, environment `npm` and the **publish** permission (`npm trust list <package>` shows it). Then _Settings → Publishing access → "Require two-factor authentication and disallow tokens"_. A package must exist before it can be configured, so publish a new package name once by hand first.
- **GitHub**: an environment named `npm`, limited to tags matching `v*`. A tag ruleset for `v*` that restricts creating, updating and deleting release tags.

</details>

## Dependency Graph

<!--- This chapter is generated automatically --->

[![Dependency graph](docs/dependency-graph.svg)](docs/dependency-graph.svg?raw=true)

## MapLibre GL JS Coverage

What MapLibre GL JS can do, and how far the SVG and PNG renderers follow it. Unsupported features are reported through the `onWarning` option. All gaps carry the label [`maplibre-parity`][parity].

✅ supported · ⚠️ partly · ❌ not yet

| Feature                               | SVG | PNG | Issue |
| ------------------------------------- | :-: | :-: | ----- |
| **Camera**                            |     |     |       |
| Mercator, globe, vertical-perspective | ✅  | ✅  |       |
| Bearing (rotation)                    | ✅  | ✅  |       |
| Pitch (tilt)                          | ❌  | ❌  | [#37] |
| Padding                               | ✅  | ✅  |       |
| Default view from the style           | ✅  | ✅  |       |
| 3D terrain                            | ❌  | ❌  | [#48] |
| Sky, fog, light                       | ❌  | ❌  | [#49] |
| **Sources**                           |     |     |       |
| Vector and raster tiles               | ✅  | ✅  |       |
| GeoJSON, inline or from a URL         | ✅  | ✅  |       |
| TileJSON (source `url`)               | ✅  | ✅  |       |
| `scheme`, `bounds`, `minzoom`         | ✅  | ✅  |       |
| Several URLs in `tiles`               | ✅  | ✅  |       |
| `image` sources                       | ✅  | ✅  |       |
| `video` sources                       | ❌  | ❌  | [#51] |
| GeoJSON `filter`, `promoteId`, …      | ✅  | ✅  |       |
| GeoJSON clustering                    | ❌  | ❌  | [#52] |
| `raster-dem`                          | ❌  | ❌  | [#47] |
| **Layers**                            |     |     |       |
| `background`, `fill`, `line`          | ✅  | ✅  |       |
| `circle`, `raster`                    | ✅  | ✅  |       |
| `symbol`                              | ⚠️  | ⚠️  | ↓     |
| `fill-extrusion`                      | ❌  | ❌  | [#45] |
| `heatmap`                             | ❌  | ❌  | [#46] |
| `hillshade`, `color-relief`           | ❌  | ❌  | [#47] |
| `fill-pattern`, `background-pattern`  | ✅  | ✅  |       |
| `line-pattern`                        | ✅  | ✅  |       |
| `line-gap-width`                      | ✅  | ✅  |       |
| Line layers on polygons               | ✅  | ✅  |       |
| `line-gradient`                       | ❌  | ❌  | [#53] |
| Other paint/layout properties         | ✅² | ✅² |       |
| **Labels and icons**                  |     |     |       |
| Icons from the sprite, SDF icons      | ✅  | ✅  |       |
| Images added with `map.addImage`³     | ✅  | ✅  |       |
| `icon-text-fit`, stretchable icons    | ✅  | ✅  |       |
| Point labels                          | ✅  | ✅  |       |
| Letter shapes of the style's glyphs   | ✅  | ✅  |       |
| Letters the glyphs lack⁵              | ✅  | ✅  |       |
| Dropping overlaps, `text-overlap`     | ✅  | ✅  |       |
| Labels along lines                    | ✅  | ✅  |       |
| Label position in polygons            | ✅  | ✅  |       |
| Line breaks, wrapping, justification  | ✅  | ✅  |       |
| Variable anchors, radial offset       | ✅  | ✅  |       |
| Right to left, Arabic letters joined  | ✅  | ✅  |       |
| Indic, Thai, letters with marks⁴      | ✅  | ✅  |       |
| Chinese, Japanese, Korean⁴            | ✅  | ✅  |       |
| Vertical text along steep lines       | ✅  | ✅  |       |
| `text-writing-mode`                   | ✅  | ✅  |       |
| `format` expressions                  | ⚠️¹ | ⚠️¹ | [#42] |
| **Expressions**                       |     |     |       |
| Filters, zoom expressions             | ✅  | ✅  |       |
| `global-state`                        | ✅  | ✅  |       |

¹ The text is drawn, its formatting is lost.

² Labels drawn from the glyph server's glyphs get their halos traced from the same distance field MapLibre draws them with: a halo wider than 3/24 of the text size fills out to the box of each glyph, as in MapLibre, and `text-halo-blur` fades it in four steps. Labels drawn as text have no distance field: there, such a halo follows the letters, and `text-halo-blur` is left out.

³ Given to the renderer as the `images` option.

⁴ As MapLibre draws them with the browser's fonts rather than the style's glyphs, they are always drawn as text, which the viewer shapes; their letters are measured by the width each adds to its cluster, CJK characters as one em.

⁵ With `labels: 'glyphs'` or `'glyphs-text'`, a letter the style's glyph server has no glyph for (such as Tifinagh in the VersaTiles glyphs) is left out, as MapLibre leaves it out. If a glyph range cannot be loaded at all, the label is drawn as text.

Labels and icons are only drawn with the `labels` option. Interaction, animation and `feature-state` do not apply to a static image.

[parity]: https://github.com/versatiles-org/versatiles-svg-renderer/issues?q=is%3Aopen+label%3Amaplibre-parity
[#37]: https://github.com/versatiles-org/versatiles-svg-renderer/issues/37
[#42]: https://github.com/versatiles-org/versatiles-svg-renderer/issues/42
[#45]: https://github.com/versatiles-org/versatiles-svg-renderer/issues/45
[#46]: https://github.com/versatiles-org/versatiles-svg-renderer/issues/46
[#47]: https://github.com/versatiles-org/versatiles-svg-renderer/issues/47
[#48]: https://github.com/versatiles-org/versatiles-svg-renderer/issues/48
[#49]: https://github.com/versatiles-org/versatiles-svg-renderer/issues/49
[#51]: https://github.com/versatiles-org/versatiles-svg-renderer/issues/51
[#52]: https://github.com/versatiles-org/versatiles-svg-renderer/issues/52
[#53]: https://github.com/versatiles-org/versatiles-svg-renderer/issues/53
