import type { Metadata } from "next";
import { DimensionalFrame, DialogSheet, SegmentTileSheet, SheetFilm } from "@/features/design-specs";

export const metadata: Metadata = {
  title: "Dimensional Drawings — Home Control Dashboard",
  description:
    "Apple-style monochrome dimensional drawings of the dashboard's segment tile and bezel dialog: slots, spacing variables, radii, layers and viewport placement measured from source.",
};

const REV = "A · 2026-12-24";

export default function DesignSpecsPage() {
  return (
    <div className="dd-root" dir="ltr">
      <div className="dd-wrap">
        <DimensionalFrame
          title="Segment tile"
          scope="Architecture only: slots, spacing, radii and layers. Content is out of scope."
          dwgNo="UI-SEGMENT-001"
          rev={REV}
          scale="1:1 unless noted"
          source="SortableSegmentCard · 3 densities surveyed"
          figs={[
            { label: "W · grid-w", value: "GRID COLUMN" },
            { label: "S1 · tile-pad", value: "12–14" },
            { label: "H1 · top-zone", value: "S1+Z1+S3" },
            { label: "R1 · r-tile", value: "12" },
            { label: "Z2 · hdr-btn", value: "44" },
            { label: "H4 · min-h", value: "H1+H2 = 108" },
          ]}
          footName="Segment tile, architecture"
          sheetNo={1}
          film={<SheetFilm sceneKind="segment" label="Segment tile — drawing film" />}
        >
          <SegmentTileSheet />
        </DimensionalFrame>

        <DimensionalFrame
          title="Bezel dialog"
          scope="Architecture only: shell, core, scrim, layers and viewport placement. Content is out of scope."
          dwgNo="UI-DIALOG-001"
          rev={REV}
          scale="1:1 unless noted"
          source="bezel modal pattern · 13 files"
          figs={[
            { label: "W · shell-w", value: "576 MAX" },
            { label: "S1 · bezel-pad", value: "6" },
            { label: "R1 · r-shell", value: "20" },
            { label: "R2 · r-core", value: "12 [TBD]" },
            { label: "Z2 · close", value: "44" },
            { label: "V1 · viewport-margin", value: "8 / 20" },
            { label: "MH · max-h", value: "100dvh−2·V1−env" },
          ]}
          footName="Bezel dialog, architecture"
          sheetNo={2}
          film={<SheetFilm sceneKind="dialog" label="Bezel dialog — drawing film" />}
        >
          <DialogSheet />
        </DimensionalFrame>
      </div>
    </div>
  );
}
