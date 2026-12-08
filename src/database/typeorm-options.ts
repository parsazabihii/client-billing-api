import { DataSourceOptions } from 'typeorm';
import { Customer, Invoice, InvoiceActivity, InvoiceLine, Payment, User } from './entities';

const entities = [Customer, User, Invoice, InvoiceLine, InvoiceActivity, Payment];

export function typeOrmOptions(env: NodeJS.ProcessEnv = process.env): DataSourceOptions {
  const driver = env.DATABASE_DRIVER ?? 'postgres';

  if (driver === 'sqlite') {
    return {
      type: 'better-sqlite3',
      database: env.DATABASE_PATH ?? ':memory:',
      entities,
      synchronize: true,
      dropSchema: true,
    };
  }

  if (!env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required when DATABASE_DRIVER is postgres.');
  }

  return {
    type: 'postgres',
    url: env.DATABASE_URL,
    entities,
    synchronize: env.DATABASE_SYNC === 'true',
  };
}
