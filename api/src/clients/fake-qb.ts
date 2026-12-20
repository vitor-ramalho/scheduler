// Chainable query-builder stub: every duplicate lookup resolves to `getOne`.
export const fakeQb = (getOne = jest.fn().mockResolvedValue(null)) => {
  const qb: Record<string, jest.Mock> = { getOne };
  for (const m of ['select', 'where', 'andWhere']) {
    qb[m] = jest.fn(() => qb);
  }
  return qb;
};
