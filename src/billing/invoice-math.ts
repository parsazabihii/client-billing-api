export type InvoiceQuote = {
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
};

export class InvoiceMathError extends Error {}

const TAX_NUMERATOR = 10;
const TAX_DENOMINATOR = 100;

export function quoteInvoice(amountCents: number[]): InvoiceQuote {
  if (amountCents.length === 0) {
    throw new InvoiceMathError('An invoice needs at least one line.');
  }

  if (amountCents.some((amount) => !Number.isInteger(amount))) {
    throw new InvoiceMathError('Amounts must be whole cents.');
  }

  const subtotalCents = amountCents.reduce((sum, amount) => sum + amount, 0);
  if (subtotalCents <= 0) {
    throw new InvoiceMathError('The invoice total must be greater than zero.');
  }

  const taxCents = Math.round((subtotalCents * TAX_NUMERATOR) / TAX_DENOMINATOR);

  return {
    subtotalCents,
    taxCents,
    totalCents: subtotalCents + taxCents,
  };
}
