import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

export type UserRole = 'owner' | 'customer';
export type InvoiceStatus = 'draft' | 'issued' | 'paid' | 'void';

@Entity('customers')
export class Customer {
  @PrimaryColumn('varchar')
  id!: string;

  @Column('varchar')
  name!: string;
}

@Entity('users')
export class User {
  @PrimaryColumn('varchar')
  id!: string;

  @Column('varchar', { unique: true })
  email!: string;

  @Column('varchar', { name: 'password_hash' })
  passwordHash!: string;

  @Column('varchar')
  role!: UserRole;

  @Column('varchar', { name: 'customer_id', nullable: true })
  customerId!: string | null;
}

@Entity('invoices')
export class Invoice {
  @PrimaryColumn('varchar')
  id!: string;

  @Column('varchar', { name: 'customer_id' })
  customerId!: string;

  @Column('varchar')
  title!: string;

  @Column('varchar')
  status!: InvoiceStatus;

  @Column('integer', { name: 'subtotal_cents', nullable: true })
  subtotalCents!: number | null;

  @Column('integer', { name: 'tax_cents', nullable: true })
  taxCents!: number | null;

  @Column('integer', { name: 'total_cents', nullable: true })
  totalCents!: number | null;

  @Column('varchar', { name: 'due_on' })
  dueOn!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}

@Entity('invoice_activities')
export class InvoiceActivity {
  @PrimaryColumn('varchar')
  id!: string;

  @Column('varchar', { name: 'invoice_id' })
  invoiceId!: string;

  @Column('varchar')
  action!: 'drafted' | 'sent' | 'paid' | 'cancelled';

  @Column('varchar')
  actor!: 'owner' | 'customer';

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}

@Entity('invoice_lines')
export class InvoiceLine {
  @PrimaryColumn('varchar')
  id!: string;

  @Column('varchar', { name: 'invoice_id' })
  invoiceId!: string;

  @Column('varchar')
  description!: string;

  @Column('integer', { name: 'amount_cents' })
  amountCents!: number;
}

@Entity('payments')
export class Payment {
  @PrimaryColumn('varchar')
  id!: string;

  @Column('varchar', { name: 'invoice_id', unique: true })
  invoiceId!: string;

  @Column('varchar', { name: 'idempotency_key', unique: true })
  idempotencyKey!: string;

  @Column('integer', { name: 'amount_cents' })
  amountCents!: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
