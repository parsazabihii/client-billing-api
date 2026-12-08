# Client Billing API

NestJS API for a service business. The owner sees every invoice. A customer sees only their own. Amounts are whole US cents, tax is 10 percent, and the same payment is recorded once.

The portfolio page is a browser sample. This process is the API.

## Rules

- A draft cannot be paid. The owner sends it first.
- A cancelled invoice cannot be paid.
- A paid invoice cannot be cancelled or paid again.
- The same `Idempotency-Key` returns the original payment.
- A different key on an invoice that is already paid does not create a second payment.
- A customer who asks for another customer's invoice gets `404`.

`$2,640.00` is `264000` cents. The API does not use floating-point money.

## Local run

PostgreSQL 16:

```bash
docker compose up -d
cp .env.example .env
npm install
npm run start:dev
```

`db/init.sql` creates the tables. Leave `DATABASE_SYNC=false`.

Open `http://127.0.0.1:3000/docs`.

Seed logins, all using `SEED_PASSWORD` from `.env`:

| Email | Role | Sees |
| --- | --- | --- |
| owner@billing.local | owner | API build, Admin panel, Monthly support |
| customer@billing.local | customer | API build, not sent yet, $2,640 |
| customer2@billing.local | customer | Admin panel, overdue, $2,420 |
| customer3@billing.local | customer | Monthly support, paid once, $990 |

`GET /invoices/:id/pdf` downloads a sent invoice. A draft has no PDF until the owner sends it. Each status change is stored as activity.

## Tests

```bash
npm test
```

Tests use SQLite in a temporary file so they do not need PostgreSQL. `npm run typecheck` checks the TypeScript.
