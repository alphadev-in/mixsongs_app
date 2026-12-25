import { describe, expect, it } from 'vitest';
import { parseCsv, slugify, toCsv } from '@/lib/csv';

describe('toCsv', () => {
  it('escapes quotes, commas, newlines and empty values', () => {
    const csv = toCsv(
      [
        { name: 'Plain', note: 'hello, world', count: 3 },
        { name: 'He said "hi"', note: 'line1\nline2', count: null },
      ],
      [
        { key: 'name', label: 'Name', value: (row) => row.name },
        { key: 'note', label: 'Note', value: (row) => row.note },
        { key: 'count', label: 'Count', value: (row) => row.count },
      ],
    );
    expect(csv).toBe('Name,Note,Count\r\nPlain,"hello, world",3\r\n"He said ""hi""","line1\nline2",');
  });

  it('round-trips through parseCsv', () => {
    const rows = [
      { a: 'x,y', b: 'q"uote' },
      { a: 'plain', b: '' },
    ];
    const csv = toCsv(rows, [
      { key: 'a', label: 'a', value: (row) => row.a },
      { key: 'b', label: 'b', value: (row) => row.b },
    ]);
    expect(parseCsv(csv)).toEqual([
      ['a', 'b'],
      ['x,y', 'q"uote'],
      ['plain', ''],
    ]);
  });
});

describe('parseCsv', () => {
  it('strips BOM and handles CRLF/LF', () => {
    expect(parseCsv('\uFEFFa,b\r\n1,2\n3,4')).toEqual([
      ['a', 'b'],
      ['1', '2'],
      ['3', '4'],
    ]);
  });

  it('keeps empty cells in the middle of a row and skips blank lines', () => {
    expect(parseCsv('a,,c\n\n,,\n1,2,')).toEqual([
      ['a', '', 'c'],
      ['1', '2', ''],
    ]);
  });

  it('supports embedded newlines and escaped quotes inside quoted cells', () => {
    expect(parseCsv('"multi\nline","say ""hi"""')).toEqual([['multi\nline', 'say "hi"']]);
  });

  it('returns an empty array for empty input', () => {
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv('   \n  ')).toEqual([]);
  });
});

describe('slugify', () => {
  it('normalises accents, punctuation and whitespace', () => {
    expect(slugify('Midnight Drive — Vol. 2')).toBe('midnight-drive-vol-2');
    expect(slugify('Café del Mar / Summer')).toBe('cafe-del-mar-summer');
    expect(slugify('   ')).toBe('');
    expect(slugify('A'.repeat(100))).toHaveLength(60);
  });
});
