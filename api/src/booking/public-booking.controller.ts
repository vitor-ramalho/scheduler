import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  CreatePublicBookingDto,
  PublicDaysQuery,
  PublicSlotsQuery,
  RescheduleDto,
  RescheduleSlotsQuery,
} from './dto/public-booking.dto';
import { PublicBookingService } from './public-booking.service';

const ip = (req: Request) => req.ip ?? 'unknown';

// The booking page is a bearer link: keep it out of referrers, caches and search engines.
const privateHeaders = (res: Response) =>
  res.set({
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex',
    'Cache-Control': 'no-store',
  });

/** No JWT here: tenant = slug (or the booking token). Every response is public-safe. */
@ApiTags('public-booking')
@Controller('public/booking')
export class PublicBookingController {
  constructor(private readonly svc: PublicBookingService) {}

  @Get('r/:token')
  view(
    @Param('token') token: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    privateHeaders(res);
    this.svc.limitRead(ip(req));
    return this.svc.view(token);
  }

  @Post('r/:token/paid')
  @HttpCode(200)
  paid(
    @Param('token') token: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    privateHeaders(res);
    return this.svc.reportPaid(token);
  }

  @Post('r/:token/cancel')
  @HttpCode(200)
  cancel(
    @Param('token') token: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    privateHeaders(res);
    return this.svc.cancel(token);
  }

  @Get('r/:token/days')
  rescheduleDays(
    @Param('token') token: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    privateHeaders(res);
    this.svc.limitRead(ip(req));
    return this.svc.rescheduleDays(token);
  }

  @Get('r/:token/slots')
  rescheduleSlots(
    @Param('token') token: string,
    @Query() q: RescheduleSlotsQuery,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    privateHeaders(res);
    this.svc.limitRead(ip(req));
    return this.svc.rescheduleSlots(token, q.date);
  }

  @Post('r/:token/reschedule')
  @HttpCode(200)
  reschedule(
    @Param('token') token: string,
    @Body() dto: RescheduleDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    privateHeaders(res);
    return this.svc.reschedule(token, dto.start);
  }

  @Get(':slug')
  profile(@Param('slug') slug: string, @Req() req: Request) {
    this.svc.limitRead(ip(req));
    return this.svc.profile(slug);
  }

  @Get(':slug/days')
  days(
    @Param('slug') slug: string,
    @Query() q: PublicDaysQuery,
    @Req() req: Request,
  ) {
    this.svc.limitRead(ip(req));
    return this.svc.days(slug, q.serviceId, q.professionalId);
  }

  @Get(':slug/slots')
  slots(
    @Param('slug') slug: string,
    @Query() q: PublicSlotsQuery,
    @Req() req: Request,
  ) {
    this.svc.limitRead(ip(req));
    return this.svc.slots(slug, q.serviceId, q.professionalId, q.date);
  }

  @Post(':slug/bookings')
  create(
    @Param('slug') slug: string,
    @Body() dto: CreatePublicBookingDto,
    @Req() req: Request,
  ) {
    return this.svc.create(slug, dto, ip(req));
  }
}
