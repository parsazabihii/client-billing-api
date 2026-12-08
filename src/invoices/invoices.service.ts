import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource, In, Repository } from 'typeorm';
import { AuthUser } from '../auth/auth-user';
import { InvoiceMathError, quoteInvoice } from '../billing/invoice-math';
import { Customer, Invoice, InvoiceActivity, InvoiceLine, Payment } from '../database/entities';
import { isUniqueViolation } from '../database/unique-violation';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { pdfFilename, renderInvoicePdf } from './invoice-pdf';
import { dueInDays, InvoiceResource, presentInvoice, presentPayment, PaymentResource } from './invoice.presenter';

@Injectable()
export class InvoicesService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Invoice) private readonly invoices: Repository<Invoice>,
    @InjectRepository(InvoiceLine) private readonly lines: Repository<InvoiceLine>,
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    @InjectRepository(InvoiceActivity) private readonly activities: Repository<InvoiceActivity>,
  ) {}

  async create(dto: CreateInvoiceDto): Promise<InvoiceResource> {
    const customer = await this.customers.findOne({ where: { id: dto.customerId } });
    if (!customer) {
      throw new NotFoundException('Customer not found.');
    }

    const quote = this.quoteOrReject(dto.lines.map((line) => line.amountCents));
    const invoice = await this.invoices.save(
      this.invoices.create({
        id: randomUUID(),
        customerId: customer.id,
        title: dto.title.trim(),
        status: 'draft',
        subtotalCents: quote.subtotalCents,
        taxCents: quote.taxCents,
        totalCents: quote.totalCents,
        dueOn: dto.dueOn ?? dueInDays(14),
      }),
    );
    await this.record(invoice.id, 'drafted', 'owner');
    const lines = await this.lines.save(
      dto.lines.map((line) =>
        this.lines.create({
          id: randomUUID(),
          invoiceId: invoice.id,
          description: line.description.trim(),
          amountCents: line.amountCents,
        }),
      ),
    );

    return this.present(invoice, lines);
  }

  async issue(id: string): Promise<InvoiceResource> {
    const invoice = await this.mustFind(id);
    if (invoice.status !== 'draft') {
      throw new ConflictException('Only a draft invoice can be sent.');
    }

    const lines = await this.linesFor(invoice.id);
    const quote = this.quoteOrReject(lines.map((line) => line.amountCents));
    invoice.status = 'issued';
    invoice.subtotalCents = quote.subtotalCents;
    invoice.taxCents = quote.taxCents;
    invoice.totalCents = quote.totalCents;
    await this.invoices.save(invoice);
    await this.record(invoice.id, 'sent', 'owner');

    return this.present(invoice, lines);
  }

  async cancel(id: string): Promise<InvoiceResource> {
    const invoice = await this.mustFind(id);
    if (invoice.status === 'paid') {
      throw new ConflictException('A paid invoice cannot be cancelled.');
    }
    if (invoice.status !== 'issued') {
      throw new ConflictException('Only a sent invoice can be cancelled.');
    }

    invoice.status = 'void';
    await this.invoices.save(invoice);
    await this.record(invoice.id, 'cancelled', 'owner');
    return this.present(invoice, await this.linesFor(invoice.id));
  }

  async list(user: AuthUser): Promise<InvoiceResource[]> {
    const where = user.role === 'owner' ? {} : { customerId: user.customerId ?? 'none' };
    const invoices = await this.invoices.find({ where, order: { createdAt: 'ASC' } });
    return this.presentMany(invoices);
  }

  async pdf(id: string, user: AuthUser): Promise<{ filename: string; body: Buffer }> {
    const invoice = await this.mustFind(id);
    this.assertCanSee(user, invoice);
    if (invoice.status === 'draft') {
      throw new ConflictException('Send the invoice before downloading it.');
    }

    const resource = await this.present(invoice, await this.linesFor(invoice.id));
    return {
      filename: pdfFilename(resource.title),
      body: renderInvoicePdf({
        title: resource.title,
        customerName: resource.customerName,
        status: resource.overdue ? 'overdue' : resource.status,
        dueOn: resource.dueOn,
        lines: resource.lines,
        taxCents: resource.taxCents,
        totalCents: resource.totalCents,
      }),
    };
  }

  async findOne(id: string, user: AuthUser): Promise<InvoiceResource> {
    const invoice = await this.mustFind(id);
    this.assertCanSee(user, invoice);
    return this.present(invoice, await this.linesFor(invoice.id));
  }

  async pay(
    invoiceId: string,
    user: AuthUser,
    idempotencyKey: string,
  ): Promise<{ payment: PaymentResource; replayed: boolean }> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const existing = await manager.findOne(Payment, { where: { idempotencyKey } });
        if (existing) {
          const invoice = await manager.findOne(Invoice, { where: { id: invoiceId } });
          if (!invoice || !this.canSee(user, invoice)) {
            throw new NotFoundException('Invoice not found.');
          }
          if (existing.invoiceId !== invoiceId) {
            throw new ConflictException('This Idempotency-Key was already used for another invoice.');
          }
          return { payment: presentPayment(existing), replayed: true };
        }

        const invoice = await manager.findOne(Invoice, { where: { id: invoiceId } });
        if (!invoice || !this.canSee(user, invoice)) {
          throw new NotFoundException('Invoice not found.');
        }
        this.assertPayable(invoice);
        if (invoice.totalCents === null) {
          throw new ConflictException('Send the invoice before it can be paid.');
        }

        const payment = manager.create(Payment, {
          id: randomUUID(),
          invoiceId: invoice.id,
          idempotencyKey,
          amountCents: invoice.totalCents,
        });
        invoice.status = 'paid';
        await manager.save(Payment, payment);
        await manager.save(Invoice, invoice);
        await manager.save(
          InvoiceActivity,
          manager.create(InvoiceActivity, {
            id: randomUUID(),
            invoiceId: invoice.id,
            action: 'paid',
            actor: user.role,
          }),
        );
        return { payment: presentPayment(payment), replayed: false };
      });
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }

      const existing = await this.payments.findOne({ where: { idempotencyKey } });
      if (existing && existing.invoiceId === invoiceId) {
        const invoice = await this.invoices.findOne({ where: { id: invoiceId } });
        if (invoice && this.canSee(user, invoice)) {
          return { payment: presentPayment(existing), replayed: true };
        }
      }

      throw new ConflictException('This invoice is already paid. No second payment was recorded.');
    }
  }

  private assertPayable(invoice: Invoice): void {
    if (invoice.status === 'paid') {
      throw new ConflictException('This invoice is already paid. No second payment was recorded.');
    }
    if (invoice.status === 'void') {
      throw new ConflictException('A cancelled invoice cannot be paid.');
    }
    if (invoice.status !== 'issued') {
      throw new ConflictException('Send the invoice before it can be paid.');
    }
  }

  private canSee(user: AuthUser, invoice: Invoice): boolean {
    return user.role === 'owner' || invoice.customerId === user.customerId;
  }

  private assertCanSee(user: AuthUser, invoice: Invoice): void {
    if (!this.canSee(user, invoice)) {
      throw new NotFoundException('Invoice not found.');
    }
  }

  private async mustFind(id: string): Promise<Invoice> {
    const invoice = await this.invoices.findOne({ where: { id } });
    if (!invoice) {
      throw new NotFoundException('Invoice not found.');
    }
    return invoice;
  }

  private async linesFor(invoiceId: string): Promise<InvoiceLine[]> {
    return this.lines.find({ where: { invoiceId }, order: { description: 'ASC' } });
  }

  private async presentMany(invoices: Invoice[]): Promise<InvoiceResource[]> {
    if (invoices.length === 0) {
      return [];
    }

    const invoiceIds = invoices.map((invoice) => invoice.id);
    const customerIds = [...new Set(invoices.map((invoice) => invoice.customerId))];
    const [lines, customers, activity] = await Promise.all([
      this.lines.find({ where: { invoiceId: In(invoiceIds) } }),
      this.customers.find({ where: { id: In(customerIds) } }),
      this.activities.find({ where: { invoiceId: In(invoiceIds) }, order: { createdAt: 'ASC' } }),
    ]);
    const names = new Map(customers.map((customer) => [customer.id, customer.name]));

    return invoices.map((invoice) =>
      presentInvoice(
        invoice,
        lines.filter((line) => line.invoiceId === invoice.id),
        names.get(invoice.customerId) ?? 'Customer',
        this.storedQuote(invoice),
        activity.filter((entry) => entry.invoiceId === invoice.id),
      ),
    );
  }

  private async present(invoice: Invoice, lines: InvoiceLine[]): Promise<InvoiceResource> {
    const [customer, activity] = await Promise.all([
      this.customers.findOne({ where: { id: invoice.customerId } }),
      this.activities.find({ where: { invoiceId: invoice.id }, order: { createdAt: 'ASC' } }),
    ]);
    return presentInvoice(invoice, lines, customer?.name ?? 'Customer', this.storedQuote(invoice), activity);
  }

  private async record(invoiceId: string, action: InvoiceActivity['action'], actor: InvoiceActivity['actor']) {
    await this.activities.save({ id: randomUUID(), invoiceId, action, actor });
  }

  private storedQuote(invoice: Invoice) {
    return {
      subtotalCents: invoice.subtotalCents ?? 0,
      taxCents: invoice.taxCents ?? 0,
      totalCents: invoice.totalCents ?? 0,
    };
  }

  private quoteOrReject(amounts: number[]) {
    try {
      return quoteInvoice(amounts);
    } catch (error) {
      if (error instanceof InvoiceMathError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }
}
