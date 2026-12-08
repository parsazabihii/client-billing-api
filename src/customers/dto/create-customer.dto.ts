import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class CreateCustomerDto {
  @ApiProperty({ example: 'Customer' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;
}
