"use client";

import type { ReactNode } from "react";
import { Table, TableCard } from "@/components/application/table/table";

export type Row = { id: string; href?: string; cells: ReactNode[] };

export function DataTable({ title, description, action, columns, rows, empty }: {
    title: string; description?: string; action?: ReactNode; columns: string[]; rows: Row[]; empty: ReactNode;
}) {
    return (
        <TableCard.Root size="sm">
            <TableCard.Header title={title} description={description} contentTrailing={action} />
            {rows.length === 0 ? <div className="px-5 py-10 text-center text-sm text-tertiary">{empty}</div> : (
                <Table aria-label={title} size="sm">
                    <Table.Header>
                        {columns.map((label, index) => <Table.Head key={label || index} id={label || `column-${index}`} label={label} aria-label={label || "Actions"} isRowHeader={index === 0} />)}
                    </Table.Header>
                    <Table.Body>
                        {rows.map((row) => (
                            <Table.Row key={row.id} id={row.id} href={row.href}>
                                {row.cells.map((cell, index) => <Table.Cell key={index}>{cell}</Table.Cell>)}
                            </Table.Row>
                        ))}
                    </Table.Body>
                </Table>
            )}
        </TableCard.Root>
    );
}
