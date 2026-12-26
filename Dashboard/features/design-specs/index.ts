/**
 * Public entry point for the design-specs feature (dimensional drawings).
 * App Router pages import from here, never from private sheet paths.
 */
export { DimensionalFrame, type DimensionalFrameProps, type DwFig } from "./DimensionalFrame";

export { DialogSheet, drawDialogSheet } from "./sheets/DialogSheet";

export { SegmentTileSheet, drawSegmentTileSheet } from "./sheets/SegmentTileSheet";

export { SheetFilm, type SheetFilmKind } from "./motion/SheetFilm";
