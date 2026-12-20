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
    body: 'Olá {{1}}, lembrete da sua consulta de {{2}} com {{3}} em {{4}} às {{5}} na {{6}}.',
    footer: FOOTER,
    buttons: ['Confirmar', 'Não poderei ir'],
    example: EXAMPLE,
  },
  {
    name: TEMPLATE_CONFIRMATION,
    language: TEMPLATE_LANG,
    category: 'UTILITY',
    body: 'Olá {{1}}, sua consulta de {{2}} com {{3}} está marcada para {{4}} às {{5}} na {{6}}.',
    footer: FOOTER,
    buttons: [],
    example: EXAMPLE,
  },
];
