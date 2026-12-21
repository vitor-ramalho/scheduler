import { IsNotEmpty, IsString, Matches } from 'class-validator';

export class EmbeddedSignupDto {
  @IsString()
  @IsNotEmpty()
  code: string;

  @Matches(/^\d+$/)
  phoneNumberId: string;

  @Matches(/^\d+$/)
  wabaId: string;
}
