import {
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetUser } from '../common/decorators/get-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';
import { ConversationService } from './conversation.service';

@ApiTags('whatsapp')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, OrganizationEnabledGuard)
@Controller('whatsapp/conversations')
export class ConversationController {
  constructor(private readonly conversations: ConversationService) {}

  @Get()
  @ApiOperation({ summary: 'WhatsApp conversations (handoff=true: paused)' })
  list(
    @GetUser('organizationId') organizationId: string,
    @Query('handoff') handoff?: string,
  ) {
    return this.conversations.list(organizationId, handoff === 'true');
  }

  @Post(':waId/release')
  @HttpCode(200)
  @ApiOperation({ summary: 'Give the conversation back to the bot' })
  async release(
    @GetUser('organizationId') organizationId: string,
    @Param('waId') waId: string,
  ) {
    if (!(await this.conversations.release(organizationId, waId))) {
      throw new NotFoundException('Conversation not found');
    }
    return { released: true };
  }
}
