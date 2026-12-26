import { describe, expect, it } from 'vitest';
import {
  buildCsv,
  escapeCsvCell,
  paiseToCsvRupees,
  UTF8_BOM,
} from '../../src/lib/csv';

describe('csv helpers', () => {
  it('prepends UTF-8 BOM for Microsoft Excel Tamil compatibility', () => {
    const csv = buildCsv(
      ['Name (EN)', 'Name (TA)', 'Price'],
      [['Ponni Rice', 'பொன்னி அரிசி', paiseToCsvRupees(6250)]]
    );

    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv).toContain('பொன்னி அரிசி');
    expect(csv).toContain('62.50');
  });

  it('escapes commas, double quotes, and newlines per RFC-4180', () => {
    expect(escapeCsvCell('Rice, 25 kg')).toBe('"Rice, 25 kg"');
    expect(escapeCsvCell('Oil "Cold Pressed"')).toBe('"Oil ""Cold Pressed"""');
    expect(escapeCsvCell('Line 1\nLine 2')).toBe('"Line 1\nLine 2"');
    expect(escapeCsvCell('அரிசி, 1 கிலோ')).toBe('"அரிசி, 1 கிலோ"');
    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell(undefined)).toBe('');
  });

  it('formats integer paise to decimal rupees cleanly including negatives', () => {
    expect(paiseToCsvRupees(0)).toBe('0.00');
    expect(paiseToCsvRupees(5)).toBe('0.05');
    expect(paiseToCsvRupees(123450)).toBe('1234.50');
    expect(paiseToCsvRupees(-750)).toBe('-7.50');
    expect(paiseToCsvRupees(null)).toBe('');
  });
});
