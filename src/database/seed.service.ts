import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { hash } from 'bcryptjs';
import { randomUUID } from 'crypto';
import { Repository } from 'typeorm';
import { quoteInvoice } from '../billing/invoice-math';
import { Customer, Invoice, InvoiceActivity, InvoiceLine, Payment, User } from './entities';

const ids = {
  customer: '11111111-1111-4111-8111-111111111111',
  customer2: '22222222-2222-4222-8222-222222222222',
  customer3: '33333333-3333-4333-8333-333333333333',
  owner: '10000000-0000-4000-8000-000000000001',
  customerUser: '10000000-0000-4000-8000-000000000002',
  customer2User: '10000000-0000-4000-8000-000000000003',
  customer3User: '10000000-0000-4000-8000-000000000004',
  website: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  support: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
  store: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
  supportPayment: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
};

@Injectable()
export class SeedService implements OnModuleInit {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    private readonly config: ConfigService,
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Invoice) private readonly invoices: Repository<Invoice>,
    @InjectRepository(InvoiceLine) private readonly lines: Repository<InvoiceLine>,
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    @InjectRepository(InvoiceActivity) private readonly activities: Repository<InvoiceActivity>,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.config.get<string>('SEED') !== 'true') {
      return;
    }

    const existing = await this.customers.findOne({ where: { id: ids.customer } });
    if (existing) {
      return;
    }

    const password = this.config.get<string>('SEED_PASSWORD');
    if (!password || password.length < 8) {
      throw new Error('SEED_PASSWORD must be at least 8 characters when SEED=true.');
    }

    const passwordHash = await hash(password, 10);
    await this.customers.save([
      { id: ids.customer, name: 'Customer' },
      { id: ids.customer2, name: 'Customer 2' },
      { id: ids.customer3, name: 'Customer 3' },
    ]);
    await this.users.save([
      { id: ids.owner, email: 'owner@billing.local', passwordHash, role: 'owner', customerId: null },
      {
        id: ids.customerUser,
        email: 'customer@billing.local',
        passwordHash,
        role: 'customer',
        customerId: ids.customer,
      },
      {
        id: ids.customer2User,
        email: 'customer2@billing.local',
        passwordHash,
        role: 'customer',
        customerId: ids.customer2,
      },
      {
        id: ids.customer3User,
        email: 'customer3@billing.local',
        passwordHash,
        role: 'customer',
        customerId: ids.customer3,
      },
    ]);

    await this.saveInvoice(ids.website, ids.customer, 'API build', 'draft', this.dueIn(14), 'owner', [
      ['Laravel API', 180_000],
      ['Documentation', 60_000],
    ]);
    await this.saveInvoice(ids.support, ids.customer2, 'Admin panel', 'issued', this.dueIn(-3), 'owner', [
      ['Admin panel', 220_000],
    ]);
    await this.saveInvoice(ids.store, ids.customer3, 'Monthly support', 'paid', this.dueIn(-30), 'customer', [
      ['Monthly support', 90_000],
    ]);
    await this.payments.save({
      id: ids.supportPayment,
      invoiceId: ids.store,
      idempotencyKey: 'support-paid-once',
      amountCents: 99_000,
    });
    this.logger.log('Sample customers and invoices are ready.');
  }

  private dueIn(days: number): string {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  private async saveInvoice(
    id: string,
    customerId: string,
    title: string,
    status: 'draft' | 'issued' | 'paid',
    dueOn: string,
    actor: 'owner' | 'customer',
    rows: [string, number][],
  ): Promise<void> {
    const quote = quoteInvoice(rows.map((row) => row[1]));
    const action = status === 'draft' ? 'drafted' : status === 'paid' ? 'paid' : 'sent';
    await this.invoices.save({
      id,
      customerId,
      title,
      status,
      dueOn,
      subtotalCents: quote.subtotalCents,
      taxCents: quote.taxCents,
      totalCents: quote.totalCents,
    });
    await this.activities.save({ id: randomUUID(), invoiceId: id, action, actor });
    await this.lines.save(
      rows.map(([description, amountCents]) => ({
        id: randomUUID(),
        invoiceId: id,
        description,
        amountCents,
      })),
    );
  }
}
