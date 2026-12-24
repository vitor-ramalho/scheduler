import {
  Body,
  Controller,
  Post,
  HttpCode,
  HttpStatus,
  UseGuards,
  Req,
  HttpException,
} from '@nestjs/common';
import type { Request } from 'express';
import { createRateLimiter } from '../common/rate-limit';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { JwtRefreshGuard } from '../common/guards/jwt-refresh.guard';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { GetUser } from '../common/decorators/get-user.decorator';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiBadRequestResponse,
  ApiForbiddenResponse,
} from '@nestjs/swagger';
import {
  AuthResponseDto,
  LogoutResponseDto,
  RegisterResponseDto,
} from './interfaces/auth-response.interface';
import { RequestWithUser } from '../common/types/request-with-user.type';

const MIN = 60_000;
// Brute force / signup spam guard. shortcut: in-memory, per process (see common/rate-limit.ts).
const loginsByIp = createRateLimiter(30, 15 * MIN);
const loginsByEmail = createRateLimiter(10, 15 * MIN);
const registersByIp = createRateLimiter(10, 60 * MIN);

const tooMany = () =>
  new HttpException(
    { statusCode: 429, code: 'RATE_LIMITED', message: 'Too many requests' },
    HttpStatus.TOO_MANY_REQUESTS,
  );

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @ApiOperation({ summary: 'Register a new user and organization' })
  @ApiCreatedResponse({
    description:
      'User and organization created; access must be released by a platform admin (no tokens)',
    type: RegisterResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'Invalid input, or code EMAIL_IN_USE / ORGANIZATION_NAME_IN_USE',
  })
  @ApiForbiddenResponse({
    description: 'login/refresh: code ORGANIZATION_INACTIVE until released',
  })
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  register(@Body() registerDto: RegisterDto, @Req() req: Request) {
    if (registersByIp(`ip:${req.ip}`)) throw tooMany();
    return this.authService.register(registerDto);
  }

  @ApiOperation({ summary: 'Login to the application' })
  @ApiOkResponse({
    description: 'Login successful',
    type: AuthResponseDto,
  })
  @ApiUnauthorizedResponse({ description: 'Invalid credentials' })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body() loginDto: LoginDto, @Req() req: Request) {
    const email = String(loginDto.email).trim().toLowerCase();
    // Both counters always tick (no short-circuit), so neither can be bypassed.
    const ipLimited = loginsByIp(`ip:${req.ip}`);
    if (loginsByEmail(`email:${email}`) || ipLimited) throw tooMany();
    return this.authService.login(loginDto);
  }

  @ApiOperation({ summary: 'Refresh access token' })
  @ApiOkResponse({
    description: 'Token successfully refreshed',
    type: AuthResponseDto,
  })
  @ApiUnauthorizedResponse({ description: 'Invalid refresh token' })
  @ApiBearerAuth()
  @UseGuards(JwtRefreshGuard)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  refreshTokens(@Req() req: RequestWithUser) {
    const userId = req.user.sub;
    const refreshToken = req.user.refreshToken;
    return this.authService.refreshTokens(userId, refreshToken);
  }

  @ApiOperation({ summary: 'Logout from the application' })
  @ApiOkResponse({
    description: 'Logout successful',
    type: LogoutResponseDto,
  })
  @ApiUnauthorizedResponse({ description: 'Invalid access token' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  logout(@GetUser('sub') userId: string) {
    return this.authService.logout(userId);
  }

  // Admin creation endpoint removed for security
  // Use database seeding or migration scripts instead
}
