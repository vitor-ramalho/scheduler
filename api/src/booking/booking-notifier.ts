import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Appointment } from '../appointments/entities/appointment.entity';
import { formatWhen } from '../common/format-when';
import { AppointmentDeposit } from '../deposits/entities/appointment-deposit.entity';
import { EmailService } from '../notification/email.service';
import { WhatsappConnectionService } from '../whatsapp/connection.service';
import { toWaId } from '../whatsapp/phone';
import {
  TEMPLATE_DEPOSIT_CONFIRMED,
  TEMPLATE_DEPOSIT_EXPIRED,
  TEMPLATE_DEPOSIT_REQUEST,
  TEMPLATE_LANG,
  TEMPLATE_LINK_BOOKING,
} from '../whatsapp/templates';
import { WhatsappApiClient } from '../whatsapp/whatsapp-api.client';

export const formatBRL = (cents: number) =>
  (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Needs: client, professional, service, organization loaded. */
type Loaded = Appointment;

/**
 * Messages to the end customer of the public link: e-mail when there is an address,
 * WhatsApp when the client consented and the template is approved (same rule as reminders).
 * Never throws: a message failure must not undo a booking.
 */
@Injectable()
export class BookingNotifier {
  private readonly logger = new Logger(BookingNotifier.name);

  constructor(
    private readonly email: EmailService,
    private readonly connections: WhatsappConnectionService,
    private readonly api: WhatsappApiClient,
    private readonly config: ConfigService,
  ) {}

  bookingUrl(a: Loaded) {
    return `${this.base()}/agendar/${a.organization.slug}/r/${a.publicToken}`;
  }

  pageUrl(a: Loaded) {
    return `${this.base()}/agendar/${a.organization.slug}`;
  }

  private base() {
    return (
      this.config.get<string>('app.publicAppUrl') ??
      'https://agendador.softv.cloud'
    );
  }

  async bookingCreated(a: Loaded, deposit: AppointmentDeposit | null) {
    const { date, time } = formatWhen(a.startDate, a.organization.timezone);
    const service = a.service?.name ?? 'atendimento';
    const url = this.bookingUrl(a);
    if (deposit) {
      const deadline = formatWhen(
        deposit.deadlineAt,
        a.organization.timezone,
      ).time;
      await this.send(
        a,
        {
          subject: `Pague o sinal para garantir seu horário - ${a.organization.name}`,
          heading: 'Falta pagar o sinal',
          lines: [
            `Seu horário de ${service} com ${a.professional.name} em ${date} às ${time} está reservado.`,
            `Para confirmar, pague o sinal de ${formatBRL(deposit.amountCents)} via Pix até ${deadline}. Sem o pagamento no prazo, o horário é liberado.`,
          ],
          link: { url, label: 'Ver o Pix e pagar' },
        },
        TEMPLATE_DEPOSIT_REQUEST,
        [
          a.client.name,
          formatBRL(deposit.amountCents),
          a.organization.name,
          deadline,
          url,
        ],
      );
      return;
    }
    await this.send(
      a,
      {
        subject: `Agendamento confirmado - ${a.organization.name}`,
        heading: 'Agendamento confirmado',
        lines: [
          `Seu horário de ${service} com ${a.professional.name} está confirmado para ${date} às ${time}.`,
        ],
        link: { url, label: 'Ver, cancelar ou remarcar' },
      },
      TEMPLATE_LINK_BOOKING,
      [
        a.client.name,
        service,
        a.professional.name,
        date,
        time,
        a.organization.name,
        url,
      ],
    );
  }

  async depositConfirmed(a: Loaded, deposit: AppointmentDeposit) {
    const { date, time } = formatWhen(a.startDate, a.organization.timezone);
    const service = a.service?.name ?? 'atendimento';
    await this.send(
      a,
      {
        subject: `Sinal recebido - ${a.organization.name}`,
        heading: 'Sinal recebido',
        lines: [
          `Recebemos seu sinal de ${formatBRL(deposit.amountCents)}. O valor será abatido no atendimento.`,
          `Seu horário de ${service} com ${a.professional.name} em ${date} às ${time} está confirmado.`,
        ],
        link: { url: this.bookingUrl(a), label: 'Ver minha reserva' },
      },
      TEMPLATE_DEPOSIT_CONFIRMED,
      [
        a.client.name,
        formatBRL(deposit.amountCents),
        service,
        date,
        time,
        a.organization.name,
      ],
    );
  }

  async depositExpired(a: Loaded) {
    const { date, time } = formatWhen(a.startDate, a.organization.timezone);
    const service = a.service?.name ?? 'atendimento';
    const page = this.pageUrl(a);
    await this.send(
      a,
      {
        subject: `Horário liberado - ${a.organization.name}`,
        heading: 'Prazo do sinal encerrado',
        lines: [
          `O prazo para pagar o sinal do seu horário de ${service} em ${date} às ${time} terminou e o horário foi liberado.`,
        ],
        link: { url: page, label: 'Agendar de novo' },
      },
      TEMPLATE_DEPOSIT_EXPIRED,
      [a.client.name, service, date, time, a.organization.name, page],
    );
  }

  private async send(
    a: Loaded,
    mail: {
      subject: string;
      heading: string;
      lines: string[];
      link?: { url: string; label: string };
    },
    template: string,
    params: string[],
  ) {
    try {
      if (a.client.email) {
        await this.email.sendCustomerNotice({
          to: a.client.email,
          greetingName: a.client.name,
          organizationName: a.organization.name,
          ...mail,
        });
      }
      const consented =
        !!a.client.whatsappConsentAt && !a.client.whatsappOptOutAt;
      if (!consented) return;
      if (
        !(await this.connections.isTemplateApproved(
          a.organization.id,
          template,
        ))
      )
        return;
      const conn = await this.connections.resolveByOrganizationId(
        a.organization.id,
      );
      if (!conn) return;
      await this.api.sendTemplate(
        { phoneNumberId: conn.phoneNumberId, accessToken: conn.accessToken },
        toWaId(a.client),
        template,
        TEMPLATE_LANG,
        params,
      );
    } catch (err) {
      this.logger.error(
        `Customer message ${template} failed for ${a.id}: ${String(err)}`,
      );
    }
  }
}
