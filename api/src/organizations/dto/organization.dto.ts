import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, IsEmail } from 'class-validator';

export class OrganizationDto {
  @IsString()
  @ApiProperty({ example: 'Acme Inc' })
  name: string;

  @IsOptional()
  @IsString()
  @ApiProperty({ example: '57425448000101' })
  identifier?: string;

  @IsOptional()
  @IsString()
  @ApiProperty({ example: '54822514520' })
  phone?: string;

  @IsOptional()
  @IsEmail()
  @ApiProperty({ example: 'acme@inc.com' })
  email?: string;
}
