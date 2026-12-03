const KEEP = new Set(['UK', 'PLC', 'LLP', 'LLC', 'LTD', 'LP', 'CIC', 'CBI', 'USA', 'US', 'NV', 'BV', 'AG', 'SA', 'S.A.', 'SARL', 'GMBH', 'HSBC', 'BP', 'IT', 'II', 'III', 'IV']);
const SMALL = new Set(['and', 'of', 'the', 'for', 'in', 'on', 'to', 'de', 'la', 'le']);

const titleWord = (word: string, index: number): string => {
  const bare = word.replace(/[^A-Za-z.]/g, '');
  if (KEEP.has(bare.toUpperCase())) return word.toUpperCase().replace('GMBH', 'GmbH');
  const lower = word.toLowerCase();
  if (index > 0 && SMALL.has(lower)) return lower;
  return lower.replace(/(^|[-'(/&])([a-z])/g, (_, lead: string, letter: string) => lead + letter.toUpperCase());
};

export const formatCompanyName = (name: string): string => {
  const letters = name.replace(/[^A-Za-z]/g, '');
  if (!letters || letters !== letters.toUpperCase()) return name;
  return name.split(/\s+/).map(titleWord).join(' ');
};
