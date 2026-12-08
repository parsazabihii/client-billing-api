import {
  Body,
  Controller,
  Get,
  Headers,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Response } from 'express';
import { AuthUser } from '../auth/auth-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { IdempotencyKeyPipe } from './idempotency-key.pipe';
import { InvoicesService } from './invoices.service';

@ApiTags('invoices')
@ApiBearerAuth()
@Controller('invoices')
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Post()
  @Roles('owner')
  @ApiCreatedResponse({ description: 'Draft invoice created. Tax is calculated in cents.' })
  create(@Body() dto: CreateInvoiceDto) {
    return this.invoices.create(dto);
  }

  @Get()
  @ApiOkResponse({ description: 'Owner sees every invoice. A customer sees only their own.' })
  list(@CurrentUser() user: AuthUser) {
    return this.invoices.list(user);
  }

  @Get(':id/pdf')
  @ApiOkResponse({ description: 'PDF for a sent invoice.' })
  async pdf(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Res() response: Response,
  ) {
    const file = await this.invoices.pdf(id, user);
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    response.send(file.body);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.invoices.findOne(id, user);
  }

  @Post(':id/issue')
  @Roles('owner')
  @ApiOkResponse({ description: 'Draft invoice is sent and can be paid.' })
  issue(@Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.issue(id);
  }

  @Post(':id/void')
  @Roles('owner')
  @ApiConflictResponse({ description: 'A paid invoice cannot be cancelled.' })
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.cancel(id);
  }

  @Post(':id/payments')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiCreatedResponse({ description: 'Payment recorded once.' })
  @ApiOkResponse({ description: 'The same Idempotency-Key returns the original payment.' })
  async pay(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key', IdempotencyKeyPipe) idempotencyKey: string,
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.invoices.pay(id, user, idempotencyKey);
    response.status(result.replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return result.payment;
  }
}
