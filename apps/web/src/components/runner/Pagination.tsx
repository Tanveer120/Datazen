import { useRunnerStore } from "@/stores/useRunnerStore";

export default function Pagination() {
  const result = useRunnerStore((s) => s.result);
  const page = useRunnerStore((s) => s.page);
  const pageSize = useRunnerStore((s) => s.pageSize);
  const setPage = useRunnerStore((s) => s.setPage);
  const execute = useRunnerStore((s) => s.execute);

  if (!result) return null;

  const totalCount = result.totalCount || result.rowCount;
  const totalPages = Math.ceil(totalCount / pageSize) || 1;
  const startRow = (page - 1) * pageSize + 1;
  const endRow = Math.min(page * pageSize, startRow + result.rowCount - 1);

  const goToPage = (p: number) => {
    setPage(p);
    setTimeout(() => execute(), 0);
  };

  let startPage = Math.max(1, page - 2);
  let endPage = Math.min(totalPages, startPage + 4);
  if (endPage - startPage < 4) {
    startPage = Math.max(1, endPage - 4);
  }

  const pages = [];
  for (let i = startPage; i <= endPage; i++) {
    pages.push(i);
  }

  return (
    <div className="flex items-center justify-between text-sm text-ink-secondary font-body bg-surface-raised px-4 py-2 border-2 border-sketch-border-divider rounded-md">
      <span>
        Row {startRow}–{endRow} of {totalCount.toLocaleString()}
        {result.isTruncated && (
          <span className="text-status-warning ml-1">(truncated)</span>
        )}
      </span>
      <div className="flex items-center gap-2">
        <span className="text-ink-tertiary mr-2">
          Page {page} of {totalPages}
        </span>
        <button
          onClick={() => goToPage(1)}
          disabled={page <= 1}
          className="page-box !w-auto"
        >
          First
        </button>
        <button
          onClick={() => goToPage(page - 1)}
          disabled={page <= 1}
          className="page-box !w-auto"
        >
          Prev
        </button>
        
        {pages.map((p) => (
          <button
            key={p}
            onClick={() => goToPage(p)}
            className={`page-box ${p === page ? "active" : ""}`}
          >
            {p}
          </button>
        ))}

        <button
          onClick={() => goToPage(page + 1)}
          disabled={page >= totalPages}
          className="page-box !w-auto"
        >
          Next
        </button>
        <button
          onClick={() => goToPage(totalPages)}
          disabled={page >= totalPages}
          className="page-box !w-auto"
        >
          Last
        </button>
      </div>
    </div>
  );
}
