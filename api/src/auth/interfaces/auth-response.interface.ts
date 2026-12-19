import { ApiProperty } from '@nestjs/swagger';

export class OrganizationDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  id: string;

  @ApiProperty({ example: 'Acme Inc' })
  name: string;

  @ApiProperty({ example: 'acme-inc' })
  slug: string;
}

export class UserDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  id: string;

  @ApiProperty({ example: 'john.doe@example.com' })
  email: string;

  @ApiProperty({ example: 'John' })
  firstName: string;

  @ApiProperty({ example: 'Doe' })
  lastName: string;

  @ApiProperty({ example: 'admin' })
  role: string;

  @ApiProperty({ example: 'admin', enum: ['admin', 'staff'] })
  orgRole: string;

  @ApiProperty({ type: OrganizationDto, nullable: true })
  organization: OrganizationDto | null;
}

export class AuthResponseDto {
  @ApiProperty({ type: UserDto })
  user: UserDto;

  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  accessToken: string;

  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  refreshToken: string;
}

export class RegisterResponseDto {
  @ApiProperty({ example: 'pending_activation' })
  status: 'pending_activation';

  @ApiProperty({
    example: {
      id: '550e8400-e29b-41d4-a716-446655440000',
      email: 'john.doe@example.com',
      firstName: 'John',
      lastName: 'Doe',
    },
  })
  user: { id: string; email: string; firstName: string; lastName: string };

  @ApiProperty({
    example: { id: '550e8400-e29b-41d4-a716-446655440000', name: 'Acme Inc' },
  })
  organization: { id: string; name: string };
}

export class LogoutResponseDto {
  @ApiProperty({ example: true })
  success: boolean;
}
