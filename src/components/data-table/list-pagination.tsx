"use client";

import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { PAGE_SIZE_OPTIONS } from "@/hooks/use-paginated-list";

type ListPaginationProps = {
  page: number;
  pageCount: number;
  total: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: readonly number[];
  isLoading?: boolean;
};

export function ListPagination({
  page,
  pageCount,
  total,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = PAGE_SIZE_OPTIONS,
  isLoading,
}: ListPaginationProps) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const pages = Array.from({ length: Math.max(pageCount, 1) }, (_, index) => index + 1);
  const sizeOptions = useMemo(() => {
    const values = new Set<number>([...pageSizeOptions, pageSize]);
    return Array.from(values).sort((a, b) => a - b);
  }, [pageSize, pageSizeOptions]);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <p className="text-sm text-muted-foreground">
        {total === 0
          ? "Nenhum registro"
          : `Mostrando ${from}–${to} de ${total}`}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        {onPageSizeChange ? (
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            Por página
            <select
              value={pageSize}
              disabled={isLoading}
              onChange={(event) => onPageSizeChange(Number(event.target.value))}
              className="h-8 rounded-md border border-input bg-background px-2 text-sm text-foreground"
            >
              {sizeOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          Página
          <select
            value={Math.min(page, Math.max(pageCount, 1))}
            disabled={isLoading || pageCount <= 1}
            onChange={(event) => onPageChange(Number(event.target.value))}
            className="h-8 min-w-16 rounded-md border border-input bg-background px-2 text-sm text-foreground"
          >
            {pages.map((pageNumber) => (
              <option key={pageNumber} value={pageNumber}>
                {pageNumber}
              </option>
            ))}
          </select>
          <span>de {pageCount}</span>
        </label>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isLoading || page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Anterior
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isLoading || page >= pageCount}
          onClick={() => onPageChange(page + 1)}
        >
          Próxima
        </Button>
      </div>
    </div>
  );
}
