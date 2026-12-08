const TABLES = {
  ownership: ['owns_person', 'owns_company'],
  listing: ['listed_person', 'listed_company'],
};

const NOTIFIED_ON = 8;

const sameRecord = (record, row) =>
  row[0] === record.from && row[1] === record.to && (record.kind === 'listing' || (row[NOTIFIED_ON] ?? null) === (record.notifiedOn ?? null));

export const recordKey = (record) => [record.kind, record.from, record.to, record.notifiedOn ?? ''].join('|');

export function withoutRecords(payload, records) {
  const kept = { ...payload };
  let removed = 0;
  for (const [kind, tables] of Object.entries(TABLES)) {
    const chosen = records.filter((record) => record.kind === kind);
    if (!chosen.length) continue;
    for (const table of tables) {
      kept[table] = payload[table].filter((row) => !chosen.some((record) => sameRecord(record, row)));
      removed += payload[table].length - kept[table].length;
    }
  }
  return { payload: kept, removed };
}
