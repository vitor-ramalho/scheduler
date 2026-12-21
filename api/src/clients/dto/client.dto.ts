import { ApiProperty, PartialType } from '@nestjs/swagger';
import {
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

  @ApiProperty({ example: 'john.doe@example.com' })
  @IsEmail()
  @IsNotEmpty()
  email: string;
}

export class UpdateClientDto extends PartialType(ClientDto) {}
