import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { RolesGuard } from './auth/roles.guard';
import { CustomersModule } from './customers/customers.module';
import { Customer, Invoice, InvoiceActivity, InvoiceLine, Payment, User } from './database/entities';
import { SeedService } from './database/seed.service';
import { typeOrmOptions } from './database/typeorm-options';
import { HealthController } from './health.controller';
import { InvoicesModule } from './invoices/invoices.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        typeOrmOptions({
          DATABASE_DRIVER: config.get<string>('DATABASE_DRIVER'),
          DATABASE_URL: config.get<string>('DATABASE_URL'),
          DATABASE_PATH: config.get<string>('DATABASE_PATH'),
          DATABASE_SYNC: config.get<string>('DATABASE_SYNC'),
        }),
    }),
    TypeOrmModule.forFeature([Customer, User, Invoice, InvoiceLine, InvoiceActivity, Payment]),
    AuthModule,
    CustomersModule,
    InvoicesModule,
  ],
  controllers: [HealthController],
  providers: [
    SeedService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
