export interface ProfitCsvRow {
  tanggal: string;
  orderId: string;
  namaPembeli: string;
  totalOmzet: number;
  totalHpp: number;
  ongkir: number;
  diskon: number;
  profitBersih: number;
}

const FORMULA_TRIGGER_RE = /^[\s]*[=+\-@\t\r]/;

/**
 * Neutralizes CSV formula injection (Excel/Sheets DDE/formula cells)
 * and properly escapes RFC 4180 quotes/commas/newlines.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = FORMULA_TRIGGER_RE.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildProfitReportCsv(rows: ReadonlyArray<ProfitCsvRow>): string {
  const headers = [
    'Tanggal',
    'Order ID',
    'Nama Pembeli',
    'Total Omzet',
    'Total HPP',
    'Ongkir',
    'Diskon',
    'Profit Bersih',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const row of rows) {
    lines.push(
      [
        row.tanggal,
        row.orderId,
        row.namaPembeli,
        Math.round(row.totalOmzet || 0),
        Math.round(row.totalHpp || 0),
        Math.round(row.ongkir || 0),
        Math.round(row.diskon || 0),
        Math.round(row.profitBersih || 0),
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  // UTF-8 BOM ensures Excel opens Indonesian characters & currency cleanly
  return `\uFEFF${lines.join('\r\n')}`;
}
