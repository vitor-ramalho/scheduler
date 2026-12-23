import { Injectable, Logger } from '@nestjs/common';
import { createTransport, Transporter } from 'nodemailer';
import { ConfigService } from '@nestjs/config';

const escapeHtml = (text: string) =>
  text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export const REMINDER_EMAIL_INTRO =
  'Este é um lembrete da sua consulta. Confira os dados:';
export const reminderEmailSubject = (organizationName: string) =>
  `Lembrete de Consulta - ${organizationName}`;

@Injectable()
export class EmailService {
  private transporter: Transporter;
  private readonly logger = new Logger(EmailService.name);

  constructor(private configService: ConfigService) {
    this.transporter = createTransport({
      host: this.configService.get('email.host'),
      port: this.configService.get('email.port'),
      secure: this.configService.get('email.secure'),
      auth: {
        user: this.configService.get('email.auth.user'),
        pass: this.configService.get('email.auth.pass'),
      },
    });
  }

  /**
   * Send appointment confirmation to client
   */
  async sendAppointmentConfirmation(data: {
    clientEmail: string;
    clientName: string;
    professionalName: string;
    date: string;
    time: string;
    organizationName: string;
    organizationPhone?: string;
    organizationEmail?: string;
  }): Promise<void> {
    try {
      const html = this.createAppointmentConfirmationTemplate(data);

      await this.transporter.sendMail({
        from: this.configService.get('email.from'),
        to: data.clientEmail,
        subject: `Confirmação de Agendamento - ${data.organizationName}`,
        html,
      });

      this.logger.log(`Confirmation email sent to ${data.clientEmail}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Failed to send confirmation email: ${message}`);
      // Don't throw - we don't want to block appointment creation if email fails
    }
  }

  /**
   * Reminder before the appointment. Unlike the other sends this one THROWS on
   * failure: the reminder log records the reason and retries. Returns the message id.
   */
  async sendAppointmentReminder(
    data: Parameters<EmailService['sendAppointmentRescheduled']>[0],
  ): Promise<string> {
    const html = this.createAppointmentConfirmationTemplate({
      ...data,
      heading: 'Lembrete de Consulta',
      intro: REMINDER_EMAIL_INTRO,
    });
    const info = (await this.transporter.sendMail({
      from: this.configService.get('email.from'),
      to: data.clientEmail,
      subject: reminderEmailSubject(data.organizationName),
      html,
    })) as { messageId?: string };
    return info.messageId ?? '';
  }

  /**
   * Tell the client their appointment moved (new time and/or professional)
   */
  async sendAppointmentRescheduled(data: {
    clientEmail: string;
    clientName: string;
    professionalName: string;
    date: string;
    time: string;
    organizationName: string;
    organizationPhone?: string;
    organizationEmail?: string;
  }): Promise<void> {
    try {
      const html = this.createAppointmentConfirmationTemplate({
        ...data,
        heading: 'Agendamento Remarcado',
        intro: 'Seu agendamento foi remarcado. Confira os novos dados:',
      });

      await this.transporter.sendMail({
        from: this.configService.get('email.from'),
        to: data.clientEmail,
        subject: `Agendamento Remarcado - ${data.organizationName}`,
        html,
      });

      this.logger.log(`Reschedule email sent to ${data.clientEmail}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Failed to send reschedule email: ${message}`);
    }
  }

  /**
   * Send new appointment notification to professional
   */
  async sendProfessionalNotification(data: {
    professionalEmail: string;
    professionalName: string;
    clientName: string;
    date: string;
    time: string;
    organizationName: string;
    organizationPhone?: string;
    organizationEmail?: string;
  }): Promise<void> {
    try {
      const html = this.createProfessionalNotificationTemplate(data);

      await this.transporter.sendMail({
        from: this.configService.get('email.from'),
        to: data.professionalEmail,
        subject: `Novo Agendamento - ${data.clientName}`,
        html,
      });

      this.logger.log(`Notification email sent to ${data.professionalEmail}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Failed to send notification email: ${message}`);
      // Don't throw - just log the error
    }
  }

  /**
   * Tell the clinic's reception something happened (e.g. a WhatsApp cancellation)
   */
  async sendReceptionNotice(data: {
    to: string;
    subject: string;
    lines: string[];
  }): Promise<void> {
    try {
      const body = data.lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('\n');
      await this.transporter.sendMail({
        from: this.configService.get('email.from'),
        to: data.to,
        subject: data.subject,
        html: `
      <!DOCTYPE html>
      <html>
      <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
        <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background-color: #4F46E5; color: white; padding: 20px; text-align: center;">
            <h1>${escapeHtml(data.subject)}</h1>
          </div>
          <div style="background-color: #f9fafb; padding: 20px;">${body}</div>
        </div>
      </body>
      </html>`,
      });
      this.logger.log(`Reception notice sent to ${data.to}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Failed to send reception notice: ${message}`);
    }
  }

  /**
   * Message to the end customer of the public link (confirmation, deposit request,
   * deposit confirmed, deposit expired). Never throws: e-mail must not break the booking.
   */
  async sendCustomerNotice(data: {
    to: string;
    subject: string;
    heading: string;
    greetingName: string;
    lines: string[];
    link?: { url: string; label: string };
    organizationName: string;
  }): Promise<void> {
    try {
      const body = data.lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('\n');
      const link = data.link
        ? `<p style="margin:24px 0"><a href="${escapeHtml(data.link.url)}" style="background:#4F46E5;color:#fff;padding:12px 18px;border-radius:6px;text-decoration:none">${escapeHtml(data.link.label)}</a></p><p style="font-size:12px;color:#666">${escapeHtml(data.link.url)}</p>`
        : '';
      await this.transporter.sendMail({
        from: this.configService.get('email.from'),
        to: data.to,
        subject: data.subject,
        html: `
      <!DOCTYPE html>
      <html>
      <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
        <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background-color: #4F46E5; color: white; padding: 20px; text-align: center;">
            <h1>${escapeHtml(data.heading)}</h1>
          </div>
          <div style="background-color: #f9fafb; padding: 20px;">
            <h2>Olá ${escapeHtml(data.greetingName)},</h2>
            ${body}
            ${link}
            <p>Atenciosamente,<br>Equipe ${escapeHtml(data.organizationName)}</p>
          </div>
        </div>
      </body>
      </html>`,
      });
      this.logger.log(`Customer notice sent: ${data.subject}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Failed to send customer notice: ${message}`);
    }
  }

  // Simple HTML email template for client confirmation
  private createAppointmentConfirmationTemplate(data: {
    heading?: string;
    intro?: string;
    clientName: string;
    professionalName: string;
    date: string;
    time: string;
    organizationName: string;
    organizationPhone?: string;
    organizationEmail?: string;
  }): string {
    const contactInfo: string[] = [];
    if (data.organizationPhone) {
      contactInfo.push(
        `<p><strong>Telefone:</strong> ${escapeHtml(data.organizationPhone)}</p>`,
      );
    }
    if (data.organizationEmail) {
      contactInfo.push(
        `<p><strong>E-mail:</strong> ${escapeHtml(data.organizationEmail)}</p>`,
      );
    }

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background-color: #4F46E5; color: white; padding: 20px; text-align: center; }
          .content { background-color: #f9fafb; padding: 20px; }
          .details { background-color: white; padding: 15px; border-left: 4px solid #4F46E5; margin: 20px 0; }
          .contact { background-color: #FEF3C7; padding: 15px; border-radius: 5px; margin: 20px 0; }
          .footer { text-align: center; color: #666; font-size: 12px; margin-top: 20px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>${data.heading ?? 'Agendamento Confirmado'}</h1>
          </div>
          <div class="content">
            <h2>Olá ${escapeHtml(data.clientName)},</h2>
            <p>${data.intro ?? 'Seu agendamento foi confirmado com sucesso!'}</p>
            <div class="details">
              <p><strong>Profissional:</strong> ${escapeHtml(data.professionalName)}</p>
              <p><strong>Data:</strong> ${escapeHtml(data.date)}</p>
              <p><strong>Horário:</strong> ${escapeHtml(data.time)}</p>
              <p><strong>Local:</strong> ${escapeHtml(data.organizationName)}</p>
            </div>
            <p>Por favor, chegue 10 minutos antes do horário agendado.</p>
            ${
              contactInfo.length > 0
                ? `
            <div class="contact">
              <p><strong>Precisa remarcar ou cancelar?</strong></p>
              <p>Entre em contato conosco:</p>
              ${contactInfo.join('\n')}
            </div>
            `
                : '<p>Se precisar remarcar ou cancelar, por favor entre em contato conosco.</p>'
            }
            <p>Atenciosamente,<br>Equipe ${escapeHtml(data.organizationName)}</p>
          </div>
          <div class="footer">
            <p>&copy; ${new Date().getFullYear()} ${escapeHtml(data.organizationName)}</p>
          </div>
        </div>
      </body>
      </html>
    `;
  }

  // Simple HTML email template for professional notification
  private createProfessionalNotificationTemplate(data: {
    professionalName: string;
    clientName: string;
    date: string;
    time: string;
    organizationName: string;
    organizationPhone?: string;
    organizationEmail?: string;
  }): string {
    return `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background-color: #10B981; color: white; padding: 20px; text-align: center; }
          .content { background-color: #f9fafb; padding: 20px; }
          .details { background-color: white; padding: 15px; border-left: 4px solid #10B981; margin: 20px 0; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>Novo Agendamento</h1>
          </div>
          <div class="content">
            <h2>Olá ${escapeHtml(data.professionalName)},</h2>
            <p>Você tem um novo agendamento!</p>
            <div class="details">
              <p><strong>Cliente:</strong> ${escapeHtml(data.clientName)}</p>
              <p><strong>Data:</strong> ${escapeHtml(data.date)}</p>
              <p><strong>Horário:</strong> ${escapeHtml(data.time)}</p>
            </div>
            <p>Por favor, revise sua agenda.</p>
            <p>Atenciosamente,<br>Sistema ${escapeHtml(data.organizationName)}</p>
          </div>
        </div>
      </body>
      </html>
    `;
  }
}
