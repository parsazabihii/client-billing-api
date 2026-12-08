import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

@Injectable()
export class IdempotencyKeyPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    const key = typeof value === 'string' ? value.trim() : '';
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(key)) {
      throw new BadRequestException('Idempotency-Key is required.');
    }

    return key;
  }
}
