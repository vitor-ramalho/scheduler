// Single source of truth for the Meta templates: phase 4 sends with these names and param order.
export const TEMPLATE_LANG = 'pt_BR';
export const TEMPLATE_REMINDER = 'lembrete_consulta';
export const TEMPLATE_CONFIRMATION = 'confirmacao_agendamento';
// Public booking link + Pix deposit (link-publico-sinal).
export const TEMPLATE_LINK_BOOKING = 'agendamento_link';
export const TEMPLATE_DEPOSIT_REQUEST = 'sinal_cobranca';
export const TEMPLATE_DEPOSIT_CONFIRMED = 'sinal_confirmado';
export const TEMPLATE_DEPOSIT_EXPIRED = 'sinal_expirado';

export interface TemplateDef {
  name: string;
  language: string;
  category: 'UTILITY';
  body: string;
  footer: string;
  buttons: string[]; // QUICK_REPLY labels
  example: string[]; // one sample per {{n}}, required by Meta
}

const FOOTER = 'Responda SAIR para não receber mais.';
const EXAMPLE = [
  'Maria',
  'Consulta',
  'Dr. João',
  '25/12/2026',
  '14:30',
  'Clínica Exemplo',
];

// Params, in order: paciente, serviço, profissional, data, hora, clínica.
export const TEMPLATE_DEFS: TemplateDef[] = [
  {
    name: TEMPLATE_REMINDER,
    language: TEMPLATE_LANG,
    category: 'UTILITY',
    // Meta rejects templates with too many variables for their length: keep the prose around them.
    body: 'Olá, {{1}}! Passando para lembrar do seu horário de {{2}} com {{3}}, marcado para {{4}} às {{5}}, na {{6}}. Por favor, confirme sua presença tocando em um dos botões abaixo. Se precisar remarcar, é só responder esta mensagem que a gente ajuda.',
    footer: FOOTER,
    buttons: ['Confirmar', 'Não poderei ir'],
    example: EXAMPLE,
  },
  {
    name: TEMPLATE_CONFIRMATION,
    language: TEMPLATE_LANG,
    category: 'UTILITY',
    body: 'Olá, {{1}}! Seu agendamento de {{2}} com {{3}} está confirmado para {{4}} às {{5}}, na {{6}}. Se precisar remarcar ou cancelar, é só responder esta mensagem. Obrigado pela preferência e até breve!',
    footer: FOOTER,
    buttons: [],
    example: EXAMPLE,
  },
  // Params: paciente, serviço, profissional, data, hora, clínica, link da reserva.
  {
    name: TEMPLATE_LINK_BOOKING,
    language: TEMPLATE_LANG,
    category: 'UTILITY',
    body: 'Olá, {{1}}! Seu agendamento de {{2}} com {{3}} está confirmado para {{4}} às {{5}}, na {{6}}. Para ver os detalhes, cancelar ou remarcar, acesse: {{7}}',
    footer: FOOTER,
    buttons: [],
    example: [
      ...EXAMPLE,
      'https://agendador.softv.cloud/agendar/exemplo/r/abc',
    ],
  },
  // Params: paciente, valor, clínica, prazo (hora), link da reserva.
  {
    name: TEMPLATE_DEPOSIT_REQUEST,
    language: TEMPLATE_LANG,
    category: 'UTILITY',
    body: 'Olá, {{1}}! Para garantir seu horário na {{3}}, pague o sinal de {{2}} via Pix até {{4}}. O QR Code e o copia e cola estão em: {{5}}. Sem o pagamento no prazo, o horário é liberado.',
    footer: FOOTER,
    buttons: [],
    example: [
      'Maria',
      'R$ 20,00',
      'Clínica Exemplo',
      '14:45',
      'https://agendador.softv.cloud/agendar/exemplo/r/abc',
    ],
  },
  // Params: paciente, valor, serviço, data, hora, clínica.
  {
    name: TEMPLATE_DEPOSIT_CONFIRMED,
    language: TEMPLATE_LANG,
    category: 'UTILITY',
    body: 'Olá, {{1}}! Recebemos seu sinal de {{2}}. Seu horário de {{3}} em {{4}} às {{5}} na {{6}} está confirmado. O valor do sinal será abatido no atendimento.',
    footer: FOOTER,
    buttons: [],
    example: [
      'Maria',
      'R$ 20,00',
      'Consulta',
      '25/12/2026',
      '14:30',
      'Clínica Exemplo',
    ],
  },
  // Params: paciente, serviço, data, hora, clínica, link da página de agendamento.
  {
    name: TEMPLATE_DEPOSIT_EXPIRED,
    language: TEMPLATE_LANG,
    category: 'UTILITY',
    body: 'Olá, {{1}}. O prazo para pagar o sinal do seu horário de {{2}} em {{3}} às {{4}} na {{5}} terminou e o horário foi liberado. Se quiser, agende de novo em: {{6}}',
    footer: FOOTER,
    buttons: [],
    example: [
      'Maria',
      'Consulta',
      '25/12/2026',
      '14:30',
      'Clínica Exemplo',
      'https://agendador.softv.cloud/agendar/exemplo',
    ],
  },
];
