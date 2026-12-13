import Papa from 'papaparse';
import { CsvPreviewResult } from '../types/market';

const MAX_CSV_BYTES = 5 * 1024 * 1024; // 5 MB

export type CsvParseOutcome =
  | { ok: true; data: CsvPreviewResult }
  | { ok: false; error: string };

export async function parseAndValidateCsvFile(
  file: File
): Promise<CsvParseOutcome> {
  if (!file.name.toLowerCase().endsWith('.csv')) {
    return {
      ok: false,
      error: `Invalid file type "${file.name}". Please upload a .csv file.`,
    };
  }

  if (file.size === 0) {
    return {
      ok: false,
      error: `The file "${file.name}" is empty (0 bytes).`,
    };
  }

  if (file.size > MAX_CSV_BYTES) {
    return {
      ok: false,
      error: `File "${file.name}" exceeds the 5 MB limit.`,
    };
  }

  let text: string;
  try {
    text = await file.text();
  } catch {
    return {
      ok: false,
      error: `Could not read "${file.name}" from disk.`,
    };
  }

  if (text.trim().length === 0) {
    return {
      ok: false,
      error: `The CSV file "${file.name}" contains no data.`,
    };
  }

  const parsed = Papa.parse<string[]>(text, {
    skipEmptyLines: 'greedy',
    header: false,
  });

  const quoteError = parsed.errors.find(
    (err) => err.type === 'Quotes' || err.code === 'MissingQuotes' || err.code === 'InvalidQuotes'
  );
  if (quoteError) {
    return {
      ok: false,
      error: `Malformed CSV quotes near row ${(quoteError.row ?? 0) + 1}: ${quoteError.message}.`,
    };
  }

  const rows = parsed.data.filter(
    (row) => Array.isArray(row) && row.some((cell) => cell.trim() !== '')
  );

  if (rows.length === 0) {
    return {
      ok: false,
      error: `No readable rows found in "${file.name}".`,
    };
  }

  const rawHeaders = rows[0].map((h) => h.trim());
  if (rawHeaders.length === 0 || rawHeaders.some((h) => h === '')) {
    return {
      ok: false,
      error:
        'Blank column header detected. Every column in the header row must have a non-empty name.',
    };
  }

  const headerSet = new Set<string>();
  for (const header of rawHeaders) {
    const normalized = header.toLowerCase();
    if (headerSet.has(normalized)) {
      return {
        ok: false,
        error: `Duplicate column header "${header}" found. Headers must be unique.`,
      };
    }
    headerSet.add(normalized);
  }

  const dataRows = rows.slice(1);
  if (dataRows.length === 0) {
    return {
      ok: false,
      error: `The file "${file.name}" has headers but no data rows.`,
    };
  }

  const expectedWidth = rawHeaders.length;
  for (let i = 0; i < dataRows.length; i++) {
    if (dataRows[i].length !== expectedWidth) {
      return {
        ok: false,
        error: `Inconsistent row width at data row ${i + 1}: expected ${expectedWidth} columns, found ${dataRows[i].length}.`,
      };
    }
  }

  let missingCellCount = 0;
  let duplicateRowCount = 0;
  const seenRows = new Set<string>();

  for (const row of dataRows) {
    for (const cell of row) {
      if (cell.trim() === '') {
        missingCellCount++;
      }
    }
    const signature = JSON.stringify(row.map((c) => c.trim()));
    if (seenRows.has(signature)) {
      duplicateRowCount++;
    } else {
      seenRows.add(signature);
    }
  }

  const issues: string[] = [];
  if (missingCellCount > 0) {
    issues.push(`${missingCellCount} missing cell${missingCellCount === 1 ? '' : 's'} detected`);
  }
  if (duplicateRowCount > 0) {
    issues.push(`${duplicateRowCount} repeated row${duplicateRowCount === 1 ? '' : 's'} beyond first occurrence`);
  }

  const status: 'Passed' | 'Review' =
    missingCellCount === 0 && duplicateRowCount === 0 ? 'Passed' : 'Review';

  return {
    ok: true,
    data: {
      fileName: file.name,
      fileSizeBytes: file.size,
      headers: rawHeaders,
      previewRows: dataRows.slice(0, 10),
      totalDataRows: dataRows.length,
      missingCellCount,
      duplicateRowCount,
      status,
      issues,
    },
  };
}
