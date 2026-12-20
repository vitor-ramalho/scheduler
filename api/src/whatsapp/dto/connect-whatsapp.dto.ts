import { IsNotEmpty, IsString } from 'class-validator';

export class ConnectWhatsappDto {
  @IsString()
  @IsNotEmpty()
  phoneNumberId: string;

  @IsString()
  @IsNotEmpty()
  wabaId: string;

  @IsString()
  @IsNotEmpty()
  displayPhone: string;

  @IsString()
  @IsNotEmpty()
  accessToken: string;
}
