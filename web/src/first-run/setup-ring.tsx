// The setup's progress as a ring of one segment per step, lit green as each
// is done, the count of done steps in its middle.

const R = 40;
const AROUND = 2 * Math.PI * R;
const GAP = 7;

export function SetupRing(props: { done: boolean[] }) {
  const n = props.done.length;
  const each = AROUND / n;
  const count = props.done.filter(Boolean).length;
  return (
    <div className="setup-ring" role="img" aria-label={`${count} of ${n} steps done`}>
      <svg viewBox="0 0 96 96" aria-hidden="true">
        {props.done.map((on, i) => (
          <circle
            // biome-ignore lint/suspicious/noArrayIndexKey: a segment is its place on the ring
            key={i}
            className={on ? "on" : undefined}
            cx="48"
            cy="48"
            r={R}
            strokeDasharray={`${each - GAP} ${AROUND}`}
            strokeDashoffset={-(i * each + GAP / 2)}
          />
        ))}
      </svg>
      <span className="setup-ring-count" aria-hidden="true">
        {count}
        <span>/{n}</span>
      </span>
    </div>
  );
}
