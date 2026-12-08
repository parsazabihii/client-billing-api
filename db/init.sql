CREATE TABLE customers (
    id varchar PRIMARY KEY,
    name varchar NOT NULL
);

CREATE TABLE users (
    id varchar PRIMARY KEY,
    email varchar NOT NULL UNIQUE,
    password_hash varchar NOT NULL,
    role varchar NOT NULL CHECK (role IN ('owner', 'customer')),
    customer_id varchar NULL REFERENCES customers (id)
);

CREATE TABLE invoices (
    id varchar PRIMARY KEY,
    customer_id varchar NOT NULL REFERENCES customers (id),
    title varchar NOT NULL,
    status varchar NOT NULL CHECK (status IN ('draft', 'issued', 'paid', 'void')),
    subtotal_cents integer NULL,
    tax_cents integer NULL,
    total_cents integer NULL,
    due_on varchar NOT NULL,
    created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (
        status = 'draft'
        OR (subtotal_cents IS NOT NULL AND tax_cents IS NOT NULL AND total_cents IS NOT NULL AND total_cents > 0)
    )
);

CREATE INDEX invoices_customer_id_idx ON invoices (customer_id);

CREATE TABLE invoice_lines (
    id varchar PRIMARY KEY,
    invoice_id varchar NOT NULL REFERENCES invoices (id) ON DELETE CASCADE,
    description varchar NOT NULL,
    amount_cents integer NOT NULL
);

CREATE TABLE invoice_activities (
    id varchar PRIMARY KEY,
    invoice_id varchar NOT NULL REFERENCES invoices (id) ON DELETE CASCADE,
    action varchar NOT NULL CHECK (action IN ('drafted', 'sent', 'paid', 'cancelled')),
    actor varchar NOT NULL CHECK (actor IN ('owner', 'customer')),
    created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX invoice_activities_invoice_id_idx ON invoice_activities (invoice_id);

CREATE TABLE payments (
    id varchar PRIMARY KEY,
    invoice_id varchar NOT NULL UNIQUE REFERENCES invoices (id),
    idempotency_key varchar NOT NULL UNIQUE,
    amount_cents integer NOT NULL CHECK (amount_cents > 0),
    created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);
