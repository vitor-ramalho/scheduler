import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  IsEmail,
  Matches,
  IsNotEmpty,
  ValidateIf,
} from 'class-validator';

export class ClientDto {
  @ApiProperty({
    example: '12526555452',
    required: false,
    type: String,
    nullable: true,
  })
  // Optional: absent, null or '' (an empty form field) skip validation; the service stores them as null.
  @ValidateIf((o: ClientDto) => o.identifier != null && o.identifier !== '')
  @Matches(/^\d{11}$/, { message: 'Identifier must be exactly 11 digits' })
  identifier?: string | null;

  @ApiProperty({ example: 'John Doe' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: '1234567890' })
  @IsString()
  @IsNotEmpty()
  phone: string;

  @ApiPropertyOptional({ example: 'john.doe@example.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({
    description:
      'Client accepts WhatsApp reminders. Date, user and source of the consent are recorded by the server.',
  })
  @IsOptional()
  @IsBoolean()
  whatsappConsent?: boolean;
}

export class UpdateClientDto extends PartialType(ClientDto) {}
