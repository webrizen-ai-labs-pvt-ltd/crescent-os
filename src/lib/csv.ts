/** Quotes every cell and stops spreadsheets from running text such as "=HYPERLINK(...)" as a formula. */
const cell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;

export const toCsv = (rows: string[][]) => `\uFEFF${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
