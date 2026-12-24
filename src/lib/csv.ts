// Parse pasted or uploaded CSV for class member import.
// Accepts:
//   school_id,full_name
//   MECH/2021/001,Jane Doe
// or one school ID per line. The first column is the school ID.

export interface ParsedCsv {
  schoolIds: string[];
  invalidRows: number;
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function parseSchoolIdCsv(text: string): ParsedCsv {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) return { schoolIds: [], invalidRows: 0 };

  let columnIndex = 0;
  let startRow = 0;

  const first = splitCsvLine(lines[0]).map((c) => c.toLowerCase());
  const headerIndex = first.findIndex((c) => /^(school[\s_-]?id|student[\s_-]?id|id)$/.test(c));
  const looksLikeHeader = headerIndex >= 0 || first.some((c) => /^(full[\s_-]?name|name)$/.test(c));

  if (looksLikeHeader) {
    columnIndex = headerIndex >= 0 ? headerIndex : 0;
    startRow = 1;
  }

  const seen = new Set<string>();
  const schoolIds: string[] = [];
  let invalidRows = 0;

  for (let i = startRow; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]);
    const value = (cells[columnIndex] ?? '').trim();
    if (value.length < 2) {
      invalidRows++;
      continue;
    }
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    schoolIds.push(value);
  }

  return { schoolIds, invalidRows };
}

// Quote one CSV field.
export function csvField(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}
