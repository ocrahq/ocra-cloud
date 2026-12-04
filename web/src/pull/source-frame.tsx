import type { ReactNode } from "react";
import type { ReadinessItem } from "../../../src/shared/index.js";
import { RequirementRow } from "./readiness-box.js";

/**
 * Where a source of merge readiness is drawn: as the row of the requirement it
 * decides, opening in place, or as a section of its own once there is no
 * requirement to sit under (a merged pull request).
 */
export function SourceFrame(props: {
  /** The requirement it decides; without one it is a section. */
  row?: ReadinessItem | undefined;
  /** The row's name in place of the requirement's. */
  label?: string | undefined;
  /** The section's accessible name and title. */
  name: string;
  title?: ReactNode;
  className?: string;
  /** Its standing: a status in the section's head. */
  status: ReactNode;
  /** Its standing in a few words, at the row's end. */
  short: ReactNode;
  /** As a row, starts open. */
  open?: boolean | undefined;
  children: ReactNode;
}) {
  if (props.row) {
    return (
      <RequirementRow item={props.row} label={props.label} tag={props.short} open={props.open}>
        {props.children}
      </RequirementRow>
    );
  }
  return (
    <section className={`card card-pad stack ${props.className ?? ""}`} aria-label={props.name}>
      <div className="row-gap checks-head">
        <h2 className="card-title grow">{props.title ?? props.name}</h2>
        {props.status}
      </div>
      {props.children}
    </section>
  );
}
