// One of a few choices, each a row with what it does under its name.

/** One of a few choices, each a row with what it does: radio buttons, so the arrow keys move between them. */
export function Choices<T extends string>(props: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  children: { value: T; name: string; says: string; tag?: string | undefined }[];
}) {
  return (
    <div className="choices" role="radiogroup" aria-label={props.label}>
      {props.children.map((c) => (
        <label key={c.value} className={`choice${c.value === props.value ? " on" : ""}`}>
          <input
            type="radio"
            name={props.label}
            value={c.value}
            checked={c.value === props.value}
            onChange={() => props.onChange(c.value)}
          />
          <span className="choice-text">
            <span className="strong">
              {c.name}
              {c.tag && <span className="choice-tag">{c.tag}</span>}
            </span>
            <span className="subtle">{c.says}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
