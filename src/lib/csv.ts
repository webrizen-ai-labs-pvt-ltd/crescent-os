/** Quotes every cell and stops spreadsheets from running text such as "=HYPERLINK(...)" as a formula. */
const cell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;

/** Tells Excel the file is UTF-8. */
export const CSV_START = "\uFEFF";
export const csvRows = (rows: string[][]) => rows.map((row) => `${row.map(cell).join(",")}\r\n`).join("");
