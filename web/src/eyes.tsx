// The mark: the front eye row of a jumping spider, two large eyes between
// two small ones. A jumping spider looks before it moves; ocra reads before
// it comments. Each eye is a ring, its pupil and a glint, drawn as one path
// in currentColor whose even-odd fill cuts the pupils, so it needs no ids.
// The drawing of public/favicon.svg and of ocra-site's icons: the apps
// share no package, so a change to the mark goes into each of them.
const n = (x: number) => Number(x.toFixed(2));
const circle = (cx: number, cy: number, r: number) =>
  `M${n(cx - r)} ${n(cy)}a${r} ${r} 0 1 0 ${n(2 * r)} 0a${r} ${r} 0 1 0 ${n(-2 * r)} 0Z`;
const eye = (cx: number, cy: number, r: number) =>
  circle(cx, cy, r) + circle(cx, cy, r * 0.56) + circle(cx - r * 0.2, cy - r * 0.22, r * 0.2);

const EYES_PATH = [eye(2.6, 4.6, 2.2), eye(10.6, 8, 5), eye(21.4, 8, 5), eye(29.4, 4.6, 2.2)].join(
  "",
);

export function EyesMark({
  size = 32,
  className,
}: {
  size?: number;
  className?: string | undefined;
}) {
  return (
    <svg
      className={className}
      width={size}
      height={(size * 14) / 32}
      viewBox="0 0 32 14"
      aria-hidden="true"
    >
      <path d={EYES_PATH} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

/** ocra's logo: the eyes on a dark tile, the same in both themes, as the app icon draws it. */
export function OcraLogo({
  size = 20,
  className,
}: {
  size?: number;
  className?: string | undefined;
}) {
  return (
    <svg
      className={className ? `ocra-logo ${className}` : "ocra-logo"}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
    >
      <rect className="ocra-logo-tile" width="64" height="64" rx="15" />
      <path className="ocra-logo-eyes" d={EYES_PATH} transform="translate(3.2 17.4) scale(1.8)" />
    </svg>
  );
}
