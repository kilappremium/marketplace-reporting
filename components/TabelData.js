import { TableScroll, TableSkeleton } from './dashboard/data-table'
import { DataTableCard } from './dashboard/shell'

export default function TabelData({
  title,
  subtitle,
  columns = [],
  rows = [],
  loading = false,
  emptyMessage = "Belum ada data.",
  getRowKey,
}) {
  return (
    <DataTableCard
      title={title}
      action={subtitle ? <p className="widget-meta">{subtitle}</p> : null}
    >

      {loading ? (
        <TableSkeleton cols={Math.max(columns.length, 3)} />
      ) : (
        <TableScroll>
          <table className="data-table">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th
                    key={column.key}
                    className={column.align === "right" ? "is-num" : undefined}
                  >
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="table-empty">
                    {emptyMessage}
                  </td>
                </tr>
              ) : (
                rows.map((row, index) => (
                  <tr key={getRowKey ? getRowKey(row, index) : row.id ?? index}>
                    {columns.map((column) => (
                      <td
                        key={column.key}
                        className={[
                          column.align === "right" ? "is-num" : "",
                          column.nowrap ? "whitespace-nowrap" : "",
                          column.className || "",
                        ].filter(Boolean).join(" ")}
                      >
                        {column.render ? column.render(row) : row[column.key] ?? "—"}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </TableScroll>
      )}
    </DataTableCard>
  );
}
