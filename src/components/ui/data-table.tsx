import type { HTMLAttributes, ReactNode } from "react";

import { cx } from "@/lib/format";

/** One column of a DataTable. */
export type DataTableColumn<Row> = {
  /** Unique within the table. */
  key: string;
  /** The column's head. */
  head: ReactNode;
  /** The label each figure takes on a phone, where the row stacks. Defaults to `head` when it is text. */
  label?: string;
  /** Figures: right-aligned in tabular figures on a wide screen. */
  numeric?: boolean;
  /** Greyed: a secondary fact (a reference, a date). */
  dim?: boolean;
  cell: (row: Row) => ReactNode;
};

/**
 * A real table of figures that line up (Tuner 7.3): a caption, column heads,
 * numeric columns right-aligned in tabular figures, an optional action at the
 * end of each row, and an optional foot (totals). On a phone each row stacks,
 * the first cell across the top and every other figure under its own label.
 * Rows stay `<tr>`, so a row is a row to a screen reader and to a test.
 */
export function DataTable<Row>({
  caption,
  captionHidden = false,
  columns,
  rows,
  rowKey,
  rowProps,
  action,
  actionHead = "Action",
  foot,
  empty,
  className,
}: {
  /** What the table is: shown above it, or read only by a screen reader with `captionHidden`. */
  caption: ReactNode;
  captionHidden?: boolean;
  columns: DataTableColumn<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  /** Extra attributes for a row (a `data-testid`). */
  rowProps?: (row: Row) => HTMLAttributes<HTMLTableRowElement> & Record<`data-${string}`, string | undefined>;
  /** The row's one action, at its end. */
  action?: (row: Row) => ReactNode;
  /** The action column's head, read by a screen reader. */
  actionHead?: string;
  /** A foot row: one cell per column (and one for the action column when there is one). */
  foot?: ReactNode[];
  /** Said in place of the table when there are no rows. */
  empty?: ReactNode;
  className?: string;
}) {
  if (rows.length === 0 && empty !== undefined) return <>{empty}</>;
  const labelOf = (column: DataTableColumn<Row>) => column.label ?? (typeof column.head === "string" ? column.head : undefined);
  return (
    <div className={cx("dtable", className)}>
      <table className="dtable__table">
        <caption className={cx("dtable__caption", captionHidden && "sr-only")}>{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" className={cx(column.numeric && "dtable__n") || undefined}>
                {column.head}
              </th>
            ))}
            {action && (
              <th scope="col">
                <span className="sr-only">{actionHead}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} {...rowProps?.(row)}>
              {columns.map((column, index) => (
                <td
                  key={column.key}
                  data-label={index === 0 ? undefined : labelOf(column)}
                  className={cx(column.numeric && "dtable__n", column.dim && "dtable__dim") || undefined}
                >
                  {column.cell(row)}
                </td>
              ))}
              {action && <td className="dtable__act">{action(row)}</td>}
            </tr>
          ))}
        </tbody>
        {foot && (
          <tfoot>
            <tr>
              {foot.map((cell, index) => (
                <td key={index} className={cx(columns[index]?.numeric && "dtable__n") || undefined} data-label={index === 0 ? undefined : columns[index] && labelOf(columns[index])}>
                  {cell}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
