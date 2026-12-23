import { slugify } from '../common/slug';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { createHash } from 'crypto';

// bcrypt only reads 72 bytes, and every JWT for a user shares its first 72, so hash the whole token first.
const digest = (token: string) =>
  createHash('sha256').update(token).digest('hex');
import { User } from '../users/entities/user.entity';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { Organization } from '../organizations/entities/organization.entity';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(Organization)
    private readonly organizationsRepository: Repository<Organization>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async login(loginDto: LoginDto) {
    const user = await this.usersRepository.findOne({
      where: { email: loginDto.email },
      relations: ['organization'],
    });

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid = await bcrypt.compare(
      loginDto.password,
      user.password,
    );

    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!user.isActive) {
      throw new UnauthorizedException('User is not active');
    }

    this.assertOrganizationEnabled(user);

    const tokens = await this.getTokens(
      user.id,
      user.email,
      user.role,
      user.organizationId,
      user.orgRole,
    );
    await this.updateRefreshToken(user.id, tokens.refreshToken);

    return {
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        orgRole: user.orgRole,
        organization: user.organization
          ? {
              id: user.organization.id,
              name: user.organization.name,
              slug: user.organization.slug,
              enabled: user.organization.enabled,
            }
          : null,
      },
      ...tokens,
    };
  }

  async register(registerDto: RegisterDto) {
    const existingUser = await this.usersRepository.findOne({
      where: { email: registerDto.email },
    });

    if (existingUser) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'EMAIL_IN_USE',
        message: 'Email already in use',
      });
    }

    const existingOrg = await this.organizationsRepository.findOne({
      where: { name: registerDto.organizationName },
    });

    if (existingOrg) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'ORGANIZATION_NAME_IN_USE',
        message: 'Organization name already in use',
      });
    }

    // A valid public-link slug (accents stripped, reserved words avoided), suffixed until free.
    const base = slugify(registerDto.organizationName);
    let slug = base;
    for (
      let n = 2;
      await this.organizationsRepository.findOne({ where: { slug } });
      n++
    ) {
      slug = `${base.slice(0, 40 - String(n).length - 1)}-${n}`;
    }

    // Create organization
    const organization = this.organizationsRepository.create({
      name: registerDto.organizationName,
      slug,
      identifier: registerDto.organizationIdentifier,
      phone: registerDto.organizationPhone,
      email: registerDto.organizationEmail,
      enabled: false, // released manually by a platform admin
    });

    await this.organizationsRepository.save(organization);

    // Hash password
    const hashedPassword = await bcrypt.hash(registerDto.password, 10);

    // Create user
    const user = this.usersRepository.create({
      email: registerDto.email,
      firstName: registerDto.firstName,
      lastName: registerDto.lastName,
      password: hashedPassword,
      isActive: true,
      role: 'user', // Regular users are 'user', not 'admin'
      orgRole: 'admin', // the registrant owns the clinic
      organizationId: organization.id,
    });

    await this.usersRepository.save(user);

    return {
      status: 'pending_activation' as const,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
      },
      organization: { id: organization.id, name: organization.name },
    };
  }

  async refreshTokens(userId: string, refreshToken: string | undefined) {
    if (!refreshToken) {
      throw new UnauthorizedException('Access denied');
    }

    const user = await this.usersRepository.findOne({
      where: { id: userId },
      relations: ['organization'],
    });

    if (!user || !user.refreshToken || !user.isActive) {
      throw new UnauthorizedException('Access denied');
    }

    const refreshTokenMatches = await bcrypt.compare(
      digest(refreshToken),
      user.refreshToken,
    );

    if (!refreshTokenMatches) {
      throw new UnauthorizedException('Access denied');
    }

    this.assertOrganizationEnabled(user);

    const tokens = await this.getTokens(
      user.id,
      user.email,
      user.role,
      user.organizationId,
      user.orgRole,
    );
    await this.updateRefreshToken(user.id, tokens.refreshToken);

    return {
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        orgRole: user.orgRole,
        organization: user.organization
          ? {
              id: user.organization.id,
              name: user.organization.name,
              slug: user.organization.slug,
              enabled: user.organization.enabled,
            }
          : null,
      },
      ...tokens,
    };
  }

  private assertOrganizationEnabled(user: User) {
    if (user.role !== 'admin' && !user.organization?.enabled) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'ORGANIZATION_INACTIVE',
        message: 'Organization access not released yet',
      });
    }
  }

  async logout(userId: string) {
    await this.usersRepository.update(userId, { refreshToken: null });
    return { success: true };
  }

  private async updateRefreshToken(userId: string, refreshToken: string) {
    const hashedRefreshToken = await bcrypt.hash(digest(refreshToken), 10);
    await this.usersRepository.update(userId, {
      refreshToken: hashedRefreshToken,
    });
  }

  private async getTokens(
    userId: string,
    email: string,
    role: string,
    organizationId: string | null,
    orgRole: string = 'staff',
  ) {
    const jwtPayload = {
      sub: userId,
      email,
      role,
      organizationId,
      orgRole,
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(jwtPayload, {
        secret: this.configService.get<string>('app.jwt.secret'),
        expiresIn: '15m',
      }),
      this.jwtService.signAsync(
        { ...jwtPayload, typ: 'refresh' },
        {
          secret: this.configService.get<string>('app.jwt.secret'),
          expiresIn: this.configService.get<string>('app.jwt.expiresIn'),
        },
      ),
    ]);

    return {
      accessToken,
      refreshToken,
    };
  }

  async createAdmin(createAdminDto: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
  }) {
    // Verificar se já existe um usuário com este email
    const existingUser = await this.usersRepository.findOne({
      where: { email: createAdminDto.email },
    });

    if (existingUser) {
      throw new BadRequestException('Email already in use');
    }

    // Hash da senha
    const hashedPassword = await bcrypt.hash(createAdminDto.password, 10);

    // Criar usuário admin
    const adminUser = this.usersRepository.create({
      email: createAdminDto.email,
      firstName: createAdminDto.firstName,
      lastName: createAdminDto.lastName,
      password: hashedPassword,
      role: 'admin',
      isActive: true,
    });

    const savedUser = await this.usersRepository.save(adminUser);

    // Gerar tokens
    const tokens = await this.getTokens(
      savedUser.id,
      savedUser.email,
      savedUser.role,
      null,
    );

    // Salvar refresh token
    savedUser.refreshToken = tokens.refreshToken;
    await this.usersRepository.save(savedUser);

    // Remover senha da resposta
    const { password, refreshToken, ...userResponse } = savedUser;

    return {
      user: userResponse,
      ...tokens,
    };
  }
}
