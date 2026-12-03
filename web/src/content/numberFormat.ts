export const formatInteger = (value: number): string => value.toLocaleString('en-GB');

export const of = ({ matched, total }: { matched: number; total: number }): string => `${formatInteger(matched)} of ${formatInteger(total)}`;
