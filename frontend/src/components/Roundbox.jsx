// Codeforces-style box: thin border, light-blue title bar.
export default function Roundbox({ title, children, className = "" }) {
  return (
    <section className={`roundbox ${className}`}>
      {title && <div className="roundbox-title">{title}</div>}
      <div className="roundbox-body">{children}</div>
    </section>
  );
}
