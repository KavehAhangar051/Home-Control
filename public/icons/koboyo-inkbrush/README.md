# Koboyo Inkbrush dashboard glyphs

Locally hosted SVG glyphs used by the Inkbrush dashboard icon style and IoT component picker.

- Source collection: [shipwithclaude/koboyo-svg](https://github.com/shipwithclaude/koboyo-svg)
- The project owner has confirmed written authorization for use of this collection.
- `lib/koboyoInkbrushIcons.json` maps UI glyph names to the local assets.
- `lib/koboyoInkbrushIconSources.json` records each selected source collection path and classifies it as an exact-name match or a closest semantic match. Across 353 registered glyph names, it contains 283 exact-name matches and 70 closest matches; `View` and `Search01` are documented aliases for the `Eye` and `Search` glyphs respectively.
- Closest-match entries are explicitly marked rather than presented as exact counterparts. In particular, `SprayCan` uses a spray bottle (no aerosol-can glyph was found) and `Scale` uses a balance-scale illustration (a related weighing/comparison glyph, but not an exact name match).

The SVG files are served locally so the icon rendering does not depend on a remote host at runtime.
