import { IsNotEmpty, IsOptional, IsString, Matches } from 'class-validator';

export class EmbeddedSignupDto {
  @IsString()
  @IsNotEmpty()
  code: string;

  // Optional: the popup does not always report them; the API then reads them from the token.
  @IsOptional()
  @Matches(/^\d+$/)
  phoneNumberId?: string;

  @IsOptional()
  @Matches(/^\d+$/)
  wabaId?: string;
}
