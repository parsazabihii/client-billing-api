import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { hash } from 'bcryptjs';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { Repository } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { User } from '../src/database/entities';

const secret = 'test-secret-value';

describe('Client billing API', () => {
  let app: INestApplication;
  let ownerToken = '';
  let customerToken = '';
  let otherToken = '';
  let customerId = '';
  let otherCustomerId = '';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();

    const users = app.get<Repository<User>>(getRepositoryToken(User));
    const passwordHash = await hash(secret, 4);
    await users.save(
      users.create({
        id: randomUUID(),
        email: 'owner@billing.local',
        passwordHash,
        role: 'owner',
        customerId: null,
      }),
    );
    ownerToken = await login('owner@billing.local');

    customerId = (await createCustomer('Customer')).id;
    otherCustomerId = (await createCustomer('Customer 2')).id;

    const customerUserId = randomUUID();
    const otherUserId = randomUUID();
    await users.save([
      users.create({
        id: customerUserId,
        email: 'customer@billing.local',
        passwordHash,
        role: 'customer',
        customerId,
      }),
      users.create({
        id: otherUserId,
        email: 'customer2@billing.local',
        passwordHash,
        role: 'customer',
        customerId: otherCustomerId,
      }),
    ]);
    customerToken = await login('customer@billing.local');
    otherToken = await login('customer2@billing.local');
  });

  afterAll(async () => {
    await app.close();
  });

  it('hides another customer invoice and shows the owner every invoice', async () => {
    const own = await issuedInvoice(customerId, 'Website', [
      { description: 'API development', amountCents: 180_000 },
      { description: 'Setup and documentation', amountCents: 60_000 },
    ]);
    const other = await issuedInvoice(otherCustomerId, 'Monthly support', [
      { description: 'Monthly support', amountCents: 90_000 },
    ]);

    expect(own.body.totalCents).toBe(264_000);
    expect(own.body.taxCents).toBe(24_000);

    const asCustomer = await request(app.getHttpServer())
      .get('/invoices')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(asCustomer.body.map((invoice: { id: string }) => invoice.id)).toEqual([own.body.id]);

    await request(app.getHttpServer())
      .get(`/invoices/${other.body.id}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(404);

    const asOwner = await request(app.getHttpServer())
      .get('/invoices')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(asOwner.body.length).toBeGreaterThanOrEqual(2);

    const asOther = await request(app.getHttpServer())
      .get('/customers')
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(200);
    expect(asOther.body).toEqual([{ id: otherCustomerId, name: 'Customer 2' }]);
  });

  it('records a payment once and rejects a second one', async () => {
    const invoice = await issuedInvoice(customerId, 'Website', [
      { description: 'API development', amountCents: 180_000 },
      { description: 'Setup and documentation', amountCents: 60_000 },
    ]);

    const first = await request(app.getHttpServer())
      .post(`/invoices/${invoice.body.id}/payments`)
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', 'evt_website_01')
      .expect(201);

    expect(first.body.amountCents).toBe(264_000);

    const replay = await request(app.getHttpServer())
      .post(`/invoices/${invoice.body.id}/payments`)
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', 'evt_website_01')
      .expect(200);

    expect(replay.body.id).toBe(first.body.id);

    await request(app.getHttpServer())
      .post(`/invoices/${invoice.body.id}/payments`)
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', 'evt_website_02')
      .expect(409);
  });

  it('refuses payment on a draft or a cancelled invoice', async () => {
    const draft = await request(app.getHttpServer())
      .post('/invoices')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        customerId,
        title: 'Store setup',
        lines: [{ description: 'Store setup', amountCents: 40_000 }],
      })
      .expect(201);

    expect(draft.body.totalCents).toBe(44_000);
    expect(draft.body.status).toBe('draft');

    await request(app.getHttpServer())
      .post(`/invoices/${draft.body.id}/payments`)
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', 'evt_draft_0001')
      .expect(409);

    await request(app.getHttpServer())
      .post(`/invoices/${draft.body.id}/issue`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);

    const sent = await request(app.getHttpServer())
      .post(`/invoices/${draft.body.id}/issue`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    expect(sent.body.activity.map((entry: { action: string }) => entry.action)).toEqual(['drafted', 'sent']);

    const pdf = await request(app.getHttpServer())
      .get(`/invoices/${draft.body.id}/pdf`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200)
      .expect('Content-Type', /pdf/);
    expect(pdf.body.toString('latin1').startsWith('%PDF')).toBe(true);

    await request(app.getHttpServer())
      .post(`/invoices/${draft.body.id}/void`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/invoices/${draft.body.id}/payments`)
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', 'evt_void_00001')
      .expect(409);
  });

  it('applies a previous credit before tax', async () => {
    const invoice = await request(app.getHttpServer())
      .post('/invoices')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        customerId,
        title: 'Booking system',
        lines: [
          { description: 'Booking API', amountCents: 120_000 },
          { description: 'Previous credit', amountCents: -20_000 },
        ],
      })
      .expect(201);

    expect(invoice.body.subtotalCents).toBe(100_000);
    expect(invoice.body.taxCents).toBe(10_000);
    expect(invoice.body.totalCents).toBe(110_000);
  });

  it('rejects a missing token and a missing idempotency key', async () => {
    await request(app.getHttpServer()).get('/invoices').expect(401);
    await request(app.getHttpServer()).get('/health').expect(200);

    const invoice = await issuedInvoice(customerId, 'Website', [
      { description: 'API development', amountCents: 50_000 },
    ]);

    await request(app.getHttpServer())
      .post(`/invoices/${invoice.body.id}/payments`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(400);
  });

  async function login(email: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: secret })
      .expect(200);

    return response.body.accessToken as string;
  }

  async function createCustomer(name: string): Promise<{ id: string }> {
    const response = await request(app.getHttpServer())
      .post('/customers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name })
      .expect(201);

    return response.body as { id: string };
  }

  async function issuedInvoice(
    forCustomerId: string,
    title: string,
    lines: { description: string; amountCents: number }[],
  ) {
    const created = await request(app.getHttpServer())
      .post('/invoices')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ customerId: forCustomerId, title, lines })
      .expect(201);

    return request(app.getHttpServer())
      .post(`/invoices/${created.body.id}/issue`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
  }
});
