import { HttpException } from '@nestjs/common';

// Contract error: the filter renders it as { error: { code, message } }.
export const adminError = (status: number, code: string, message: string) =>
  new HttpException({ code, message }, status);
