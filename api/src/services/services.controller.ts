import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBody,
  ApiParam,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { ServicesService } from './services.service';
import { ServiceDto, UpdateServiceDto } from './dto/service.dto';
import { GetUser } from '../common/decorators/get-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';

@ApiTags('services')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, OrganizationEnabledGuard)
@Controller('services')
export class ServicesController {
  constructor(private readonly servicesService: ServicesService) {}

  @ApiOperation({ summary: 'Create a service (type of appointment)' })
  @ApiResponse({ status: 201, description: 'Service created successfully' })
  @ApiResponse({ status: 400, description: 'professionalIds of another org' })
  @ApiBody({ type: ServiceDto })
  @Post()
  create(
    @Body() data: ServiceDto,
    @GetUser('organizationId') organizationId: string,
  ) {
    return this.servicesService.create(data, organizationId);
  }

  @ApiOperation({ summary: 'Get all services for an organization' })
  @ApiResponse({ status: 200, description: 'List of services' })
  @Get()
  findAll(@GetUser('organizationId') organizationId: string) {
    return this.servicesService.findAll(organizationId);
  }

  @ApiOperation({ summary: 'Update a service' })
  @ApiResponse({ status: 200, description: 'Service updated successfully' })
  @ApiResponse({ status: 404, description: 'Service not found' })
  @ApiParam({ name: 'id', description: 'ID of the service' })
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() data: UpdateServiceDto,
    @GetUser('organizationId') organizationId: string,
  ) {
    return this.servicesService.update(id, data, organizationId);
  }

  @ApiOperation({ summary: 'Delete a service' })
  @ApiResponse({ status: 200, description: 'Service deleted successfully' })
  @ApiResponse({ status: 404, description: 'Service not found' })
  @ApiParam({ name: 'id', description: 'ID of the service' })
  @Delete(':id')
  remove(
    @Param('id') id: string,
    @GetUser('organizationId') organizationId: string,
  ) {
    return this.servicesService.remove(id, organizationId);
  }
}
