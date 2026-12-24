import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';

const DEFAULTS: Record<number, [string, string]> = {
  400: ['VALIDATION_ERROR', 'Dados inválidos.'],
  401: ['UNAUTHORIZED', 'Não autorizado.'],
  403: ['FORBIDDEN', 'Acesso negado.'],
  404: ['NOT_FOUND', 'Não encontrado.'],
  409: ['CONFLICT', 'Conflito.'],
  503: ['SERVICE_UNAVAILABLE', 'Serviço indisponível.'],
};

/** Renders every error of the internal admin API as the contract's { error: { code, message } }. */
@Catch()
export class InternalAdminExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('InternalAdmin');

  catch(err: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (!(err instanceof HttpException)) {
      this.logger.error(
        err instanceof Error ? err.message : String(err),
        err instanceof Error ? err.stack : undefined,
      );
      return res.status(500).json({
        error: { code: 'INTERNAL_ERROR', message: 'Erro interno.' },
      });
    }
    const status = err.getStatus();
    const body = err.getResponse();
    const [defCode, defMsg] = DEFAULTS[status] ?? ['ERROR', 'Erro.'];
    let code = defCode;
    let message = defMsg;
    if (typeof body === 'object' && body !== null) {
      const b = body as { code?: unknown; message?: unknown };
      if (typeof b.code === 'string') code = b.code;
      // ValidationPipe gives an array of messages (pt-BR in our DTOs): the first is the most specific.
      if (Array.isArray(b.message) && typeof b.message[0] === 'string')
        message = b.message[0];
      else if (typeof b.message === 'string' && typeof b.code === 'string')
        message = b.message;
    }
    return res.status(status).json({ error: { code, message } });
  }
}
