import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { WhatsappConfig } from '../config/whatsapp.config';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { EmbeddedSignupDto } from './dto/embedded-signup.dto';
import { WhatsappApiError } from './whatsapp-api.client';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetUser } from '../common/decorators/get-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';
import { WhatsappConnectionService } from './connection.service';

const REFRESH_EVERY_MS = 10 * 60 * 1000;

@ApiTags('whatsapp')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, OrganizationEnabledGuard)
@Controller('whatsapp/connection')
export class WhatsappConnectionController {
  constructor(
    private readonly connections: WhatsappConnectionService,
    private readonly config: ConfigService,
  ) {}

  @Get('signup-config')
  @ApiOperation({ summary: 'Public Meta ids the Embedded Signup popup needs' })
  signupConfig() {
    const c = this.config.get<WhatsappConfig>('whatsapp');
    const enabled = !!(
      c?.appId &&
      c.appSecret &&
      c.signupConfigId &&
      c.tokenKey
    );
    return enabled
      ? {
          enabled,
          appId: c!.appId,
          configId: c!.signupConfigId,
          graphVersion: c!.graphVersion,
        }
      : { enabled };
  }

  @Post('embedded-signup')
  @UseGuards(RolesGuard)
  @Roles('admin')
  @ApiOperation({
    summary: 'Connect the clinic WhatsApp from Meta Embedded Signup',
  })
  async embeddedSignup(
    @GetUser('organizationId') organizationId: string,
    @Body() dto: EmbeddedSignupDto,
  ) {
    try {
      return await this.connections.connectEmbedded(organizationId, dto);
    } catch (err) {
      if (err instanceof WhatsappApiError)
        throw new BadRequestException(err.message);
      throw err;
    }
  }

  @Get()
  @ApiOperation({ summary: 'WhatsApp connection status and template states' })
  async get(@GetUser('organizationId') organizationId: string) {
    await this.connections.refreshTemplates(organizationId, REFRESH_EVERY_MS);
    return this.connections.getPublic(organizationId);
  }
}
