// Dates are stored as UTC; people read them in the clinic's timezone.
export function formatWhen(start: Date, timeZone: string) {
  const date = new Date(start);
  return {
    date: date.toLocaleDateString('pt-BR', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone,
    }),
    time: date.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone,
    }),
  };
}
