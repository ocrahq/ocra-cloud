/** A suggested change's new text, as code. */
export function SuggestionText(props: { text: string }) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a line longer than the box scrolls, so the keyboard can reach it
    <pre className="suggestion-text" tabIndex={0}>
      {props.text === "" ? <span className="subtle">Delete these lines</span> : props.text}
    </pre>
  );
}
