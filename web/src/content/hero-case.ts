export const heroCase = {
  number: '02873779',
  name: 'Robinbest Limited',
  chain: [
    { name: 'Mr Salim Ahmed Said', kind: 'Person', stake: '75–100%', note: 'owns the holding company' },
    { name: 'THE WILLETT HOTEL LIMITED', kind: 'Company', stake: '75–100%', note: 'on the OFAC list, matched by registration number' },
  ],
  effective: '56.25–100%',
  ofac: { word: 'Blocked', tone: 'blocked' },
  uk: { word: 'Not owned or controlled', tone: 'clear' },
  caption: 'A real memo from the 1 December 2026 register: Robinbest Limited, company 02873779. Mr Salim Ahmed Said holds 75–100% of THE WILLETT HOTEL LIMITED, which holds 75–100% of Robinbest, an effective 56.25–100%. The Willett Hotel is on the OFAC list, so the OFAC 50% rule blocks the company. The UK test finds no listed party that holds more than 50% or controls it.',
} as const;
