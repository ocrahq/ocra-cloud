import { modelMark, providerMark } from "./provider-marks.js";
import { useProviders } from "./ui.js";

/**
 * A provider's own mark on a quiet tile, in its brand colours where it has
 * them and in ink where its mark is black; a name the gateway does not list
 * gets its first two letters.
 */
export function ProviderLogo(props: {
  name: string;
  label: string;
  size?: number;
  /** A model it serves, drawn with the model family's own mark where there is one. */
  model?: string;
}) {
  const size = props.size ?? 32;
  const mark = props.model ? modelMark(props.model, props.name) : providerMark(props.name);
  const inner = size * 0.56;
  return (
    <span className="prov-logo" style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {!mark ? (
        props.label.replace(/[^A-Za-z0-9]/g, "").slice(0, 2)
      ) : "src" in mark ? (
        <img src={mark.src} width={inner} height={inner} alt="" draggable={false} />
      ) : (
        <svg
          width={inner}
          height={inner}
          viewBox="0 0 24 24"
          fill="currentColor"
          fillRule={mark.evenodd ? "evenodd" : undefined}
          aria-hidden="true"
          focusable="false"
        >
          {mark.d.map((d) => (
            <path key={d} d={d} />
          ))}
        </svg>
      )}
    </span>
  );
}

/** A provider as a row names it: its mark, then the name the gateway gives it. */
export function ProviderName(props: { name: string }) {
  const label = useProviders()?.find((p) => p.name === props.name)?.label ?? props.name;
  return (
    <span className="provider-name">
      <ProviderLogo name={props.name} label={label} size={18} />
      {label}
    </span>
  );
}
