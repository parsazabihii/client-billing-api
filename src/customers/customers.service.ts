import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { Repository } from 'typeorm';
import { AuthUser } from '../auth/auth-user';
import { Customer } from '../database/entities';
import { CreateCustomerDto } from './dto/create-customer.dto';

@Injectable()
export class CustomersService {
  constructor(@InjectRepository(Customer) private readonly customers: Repository<Customer>) {}

  async create(dto: CreateCustomerDto): Promise<Customer> {
    const customer = this.customers.create({
      id: randomUUID(),
      name: dto.name.trim(),
    });

    return this.customers.save(customer);
  }

  async list(user: AuthUser): Promise<Customer[]> {
    if (user.role === 'owner') {
      return this.customers.find({ order: { name: 'ASC' } });
    }

    if (!user.customerId) {
      return [];
    }

    return this.customers.find({ where: { id: user.customerId } });
  }

  async findOne(id: string, user: AuthUser): Promise<Customer> {
    if (user.role === 'customer' && user.customerId !== id) {
      throw new NotFoundException('Customer not found.');
    }

    const customer = await this.customers.findOne({ where: { id } });
    if (!customer) {
      throw new NotFoundException('Customer not found.');
    }

    return customer;
  }
}
