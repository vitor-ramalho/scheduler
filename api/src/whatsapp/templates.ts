// Single source of truth for the Meta templates: phase 4 sends with these names and param order.
export const TEMPLATE_LANG = 'pt_BR';
export const TEMPLATE_REMINDER = 'lembrete_consulta';
export const TEMPLATE_CONFIRMATION = 'confirmacao_agendamento';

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
];
