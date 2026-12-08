import { InvoiceMathError, quoteInvoice } from './invoice-math';

describe('quoteInvoice', () => {
  it('adds 10 percent tax in whole cents', () => {
    expect(quoteInvoice([180_000, 60_000])).toEqual({
      subtotalCents: 240_000,
      taxCents: 24_000,
      totalCents: 264_000,
    });
  });

  it('applies a credit before tax', () => {
    expect(quoteInvoice([120_000, -20_000])).toEqual({
      subtotalCents: 100_000,
      taxCents: 10_000,
      totalCents: 110_000,
    });
  });

  it('rejects a total that is not positive', () => {
    expect(() => quoteInvoice([100, -100])).toThrow(InvoiceMathError);
  });
});
