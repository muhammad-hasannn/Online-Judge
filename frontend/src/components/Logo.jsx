// Two bars (yellow + blue), same drawing as public/favicon.svg.
export default function Logo({ size = 30 }) {
  return (
    <svg
      className="logo-icon"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="5" y="12" width="9" height="17" rx="1.5" fill="var(--logo-yellow)" />
      <rect x="18" y="3" width="9" height="26" rx="1.5" fill="var(--logo-blue)" />
    </svg>
  );
}
