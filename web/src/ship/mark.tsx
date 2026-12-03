import { useId } from "react";
import { EyesMark } from "../eyes.js";

// Ship mode's mark: ocra's logo with its eyes in sunglasses, a band-aid marked Beta
// stuck across one corner. The small eyes stay out beside the frames; two
// glints are cut from each lens.

const SHADES =
  "M4.2 3.2H27.8V4.6H27.1V7C27.1 10.3 24.8 12.8 21.6 12.8C18.3 12.8 16 10.3 16 7C16 10.3 13.7 12.8 10.5 12.8C7.2 12.8 4.9 10.3 4.9 7V4.6H4.2Z" +
  "M0.4 4.6a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0Z" +
  "M27.2 4.6a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0Z";
const GLINTS = "M7.2 10L8.9 6.1M9.9 10.4L10.7 8.6M18.3 10L20 6.1M21 10.4L21.8 8.6";

function ShadesMark(props: { size?: number; className?: string }) {
  const size = props.size ?? 20;
  // An id that is also a valid URL fragment, whatever React's ids look like.
  const mask = `ship-glints-${useId().replace(/[^\w-]/g, "")}`;
  return (
    <svg
      className={props.className}
      width={size}
      height={(size * 14) / 32}
      viewBox="0 0 32 14"
      aria-hidden="true"
    >
      <defs>
        <mask id={mask} maskUnits="userSpaceOnUse" x="-1" y="-1" width="34" height="16">
          <rect x="-1" y="-1" width="34" height="16" fill="white" />
          <path d={GLINTS} stroke="black" strokeWidth="0.95" strokeLinecap="round" fill="none" />
        </mask>
      </defs>
      <path d={SHADES} fill="currentColor" mask={`url(#${mask})`} />
    </svg>
  );
}

/** The band-aid, named Beta; placed by its parent (ship.css). */
function BetaAid() {
  return (
    <span className="beta-aid" role="img" aria-label="Beta">
      <span aria-hidden="true">Beta</span>
    </span>
  );
}

/** Ship mode's mark at rest, a 20 px tile, as headings show it. */
export function ShipMark() {
  return (
    <span className="ship-mark">
      <ShadesMark size={18} />
      <BetaAid />
    </span>
  );
}

/**
 * The rail's mark, both at once: the eyes in Classic, the shades and the
 * band-aid in Ship mode. ship.css moves between them when the frame does.
 */
export function ModeMark() {
  return (
    <span className="mode-mark" aria-hidden="true">
      <EyesMark size={18} className="mode-eyes" />
      <ShadesMark size={18} className="mode-shades" />
      <BetaAid />
    </span>
  );
}
