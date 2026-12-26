import type { ReactNode } from "react";
import "./dimensional.css";

/**
 * HTML title block + sheet footer, per the dimensional-drawing skill page
 * structure: DWG NO / REV / SHEETS / UNITS / SOURCE cells, general NOTES in
 * two columns, a key-variables row, then the sheet and its footer line.
 * Identity goes in the footer (no title block on the sheet itself).
 */

export interface DwFig {
  readonly label: string;
  readonly value: string;
}

export interface DimensionalFrameProps {
  readonly title: string;
  readonly scope: string;
  readonly dwgNo: string;
  readonly rev: string;
  readonly scale: string;
  readonly source: string;
  readonly figs: readonly DwFig[];
  readonly footName: string;
  readonly sheetNo: number;
  readonly children: ReactNode;
  readonly film?: ReactNode;
}

const GENERAL_NOTES: readonly [readonly string[], readonly string[]] = [
  [
    "Do not scale from screen. Read the numbers.",
    "All dimensions in CSS px at 1×, measured from source.",
    "Slots are placeholders. Text, icons and copy are out of scope.",
  ],
  [
    "Every dimension is a variable (S1, R2, H3…). Tables give code, name, value.",
    "HUG = sized by content · FLEX = remaining space · FILL = parent width.",
    "Fluid clamps are drawn at a stated reference; ranges live in the tables.",
    "Grayscale by design. Color is out of scope.",
  ],
];

function MetaCell({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="dd-lbl">{label}</div>
      <div className="dd-v">{value}</div>
    </div>
  );
}

export function DimensionalFrame({
  title,
  scope,
  dwgNo,
  rev,
  scale,
  source,
  figs,
  footName,
  sheetNo,
  children,
  film,
}: DimensionalFrameProps) {
  const [notesCol1, notesCol2] = GENERAL_NOTES;

  return (
    <section className="dd-sheetwrap">
      <header className="dd-tb">
        <div className="dd-big">
          <div>
            <div className="dd-lbl">UI component · dimensional drawing</div>
            <h1>{title}</h1>
          </div>
          <div className="dd-v" style={{ color: "var(--dd-ink2)" }}>
            {scope}
          </div>
        </div>
        <MetaCell label="Dwg no." value={dwgNo} />
        <MetaCell label="Rev" value={rev} />
        <MetaCell label="Sheets" value="1" />
        <MetaCell label="Units" value="CSS px @ 1×" />
        <MetaCell label="Scale" value={scale} />
        <MetaCell label="Source" value={source} />
        <div className="dd-notes">
          <div>
            <span className="dd-nh">
              NOTES:<span>(UNLESS OTHERWISE SPECIFIED)</span>
            </span>
            <ol>
              {notesCol1.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ol>
          </div>
          <div>
            <span className="dd-nh" aria-hidden="true">
              &nbsp;
            </span>
            <ol start={notesCol1.length + 1}>
              {notesCol2.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ol>
          </div>
        </div>
        <div className="dd-figs">
          {figs.map((fig) => (
            <div key={fig.label}>
              <div className="dd-lbl">{fig.label}</div>
              <div className="dd-v">{fig.value}</div>
            </div>
          ))}
        </div>
      </header>
      <div className="dd-scroll">{children}</div>
      <div className="dd-foot">
        <span>2026-12-24 &nbsp;|&nbsp; UI component reference</span>
        <span>
          <b>{footName}</b> &nbsp;|&nbsp; {sheetNo}
        </span>
      </div>
      {film}
    </section>
  );
}
