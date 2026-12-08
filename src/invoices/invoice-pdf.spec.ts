import { renderInvoicePdf } from './invoice-pdf';

describe('renderInvoicePdf', () => {
  it('builds a PDF that names the studio work and the tax', () => {
    const file = renderInvoicePdf({
      title: 'API build',
      customerName: 'Customer',
      status: 'issued',
      dueOn: '2026-12-23',
      lines: [{ description: 'Laravel API', amountCents: 180_000 }],
      taxCents: 18_000,
      totalCents: 198_000,
    });

    const text = file.toString('latin1');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('API build');
    expect(text).toContain('Tax 10%');
    expect(text).toContain('$1,980.00');
  });
});