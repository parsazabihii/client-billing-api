import { Invoice, InvoiceActivity, InvoiceLine, Payment } from '../database/entities';

export type InvoiceResource = {
  id: string;
  customerId: string;
  customerName: string;
  title: string;
  status: Invoice['status'];
  dueOn: string;
  overdue: boolean;
  currency: 'USD';
  lines: { description: string; amountCents: number }[];
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  activity: { action: InvoiceActivity['action']; actor: InvoiceActivity['actor'] }[];
};

export type PaymentResource = {
  id: string;
  invoiceId: string;
  amountCents: number;
  currency: 'USD';
  idempotencyKey: string;
};

export function presentInvoice(
  invoice: Invoice,
  lines: InvoiceLine[],
  customerName: string,
  quote: { subtotalCents: number; taxCents: number; totalCents: number },
  activity: InvoiceActivity[],
  today = new Date().toISOString().slice(0, 10),
): InvoiceResource {
  return {
    id: invoice.id,
    customerId: invoice.customerId,
    customerName,
    title: invoice.title,
    status: invoice.status,
    dueOn: invoice.dueOn,
    overdue: invoice.status === 'issued' && invoice.dueOn < today,
    currency: 'USD',
    lines: lines.map((line) => ({
      description: line.description,
      amountCents: line.amountCents,
    })),
    subtotalCents: quote.subtotalCents,
    taxCents: quote.taxCents,
    totalCents: quote.totalCents,
    activity: activity.map((entry) => ({ action: entry.action, actor: entry.actor })),
  };
}

export function dueInDays(days: number, from = new Date()): string {
  const date = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate() + days));
  return date.toISOString().slice(0, 10);
}

export function presentPayment(payment: Payment): PaymentResource {
  return {
    id: payment.id,
    invoiceId: payment.invoiceId,
    amountCents: payment.amountCents,
    currency: 'USD',
    idempotencyKey: payment.idempotencyKey,
  };
}
