// "< 1 2 [3] 4 5 ... 12 >" style page links. `onChange(pageNumber)` is called on click.
export default function Pagination({ page, totalPages, onChange }) {
  if (!totalPages || totalPages <= 1) return null;

  const wanted = new Set([1, totalPages]);
  for (let p = page - 2; p <= page + 2; p++) {
    if (p >= 1 && p <= totalPages) wanted.add(p);
  }
  const numbers = [...wanted].sort((a, b) => a - b);

  const items = [];
  numbers.forEach((n, i) => {
    if (i > 0 && n - numbers[i - 1] > 1) items.push("gap-" + n);
    items.push(n);
  });

  return (
    <nav className="pagination" aria-label="Pages">
      <button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        &larr; Previous
      </button>
      {items.map((item) =>
        typeof item === "string" ? (
          <span key={item} className="pagination-gap">...</span>
        ) : (
          <button
            key={item}
            type="button"
            className={item === page ? "current" : ""}
            aria-current={item === page ? "page" : undefined}
            onClick={() => onChange(item)}
          >
            {item}
          </button>
        )
      )}
      <button type="button" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        Next &rarr;
      </button>
    </nav>
  );
}
