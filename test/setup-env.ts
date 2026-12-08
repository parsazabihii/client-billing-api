import { existsSync, rmSync } from 'fs';
import { join } from 'path';

const databasePath = join(__dirname, 'tmp.sqlite');
if (existsSync(databasePath)) {
  rmSync(databasePath);
}

process.env.DATABASE_DRIVER = 'sqlite';
process.env.DATABASE_PATH = databasePath;
process.env.JWT_SECRET = 'test-jwt-secret-value';
process.env.SEED = 'false';
process.env.DATABASE_SYNC = 'false';
