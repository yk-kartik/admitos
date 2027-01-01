export async function loadRowsByIds<Id extends string | number, Row>(
  ids: readonly Id[],
  loadRows: (uniqueIds: Id[]) => Promise<Row[]>,
): Promise<Row[]> {
  const uniqueIds = [...new Set(ids)];
  return uniqueIds.length ? loadRows(uniqueIds) : [];
}
