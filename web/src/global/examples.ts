export interface GlobalExample {
  lei: string;
  name: string;
  country: string;
  why: string;
  expect: { OFAC: string; UK: string; EU: string };
}

export const GLOBAL_EXAMPLES: GlobalExample[] = [
  {
    lei: '5299007PQV6X4DPL9Y20', name: 'LUKOIL INTERNATIONAL GmbH', country: 'Austria',
    why: 'Its consolidating parent, PJSC Lukoil, is on the OFAC SDN list, which quotes Lukoil\'s LEI.',
    expect: { OFAC: 'CONTROL INDICATED, PERCENTAGE UNKNOWN', UK: 'NO LISTING FOUND', EU: 'NO LISTING FOUND' },
  },
  {
    lei: '2549002AK79F82L58C28', name: 'NAYARA ENERGY SINGAPORE PTE. LIMITED', country: 'Singapore',
    why: 'Its Indian parent, Nayara Energy Limited, is on the UK and EU lists but not on OFAC.',
    expect: { OFAC: 'NO LISTING FOUND', UK: 'CONTROL INDICATED, PERCENTAGE UNKNOWN', EU: 'CONTROL INDICATED, PERCENTAGE UNKNOWN' },
  },
  {
    lei: '254900F23AOTVJF93825', name: 'Banco VTB Africa S.A.', country: 'Angola',
    why: 'Listed by OFAC in its own name, and its parent VTB Bank is listed too.',
    expect: { OFAC: 'LISTED', UK: 'LEAD ONLY', EU: 'NO LISTING FOUND' },
  },
  {
    lei: '52990002BY85ORK97W78', name: 'GPB (Schweiz) AG', country: 'Switzerland',
    why: 'A Swiss bank consolidated by Gazprombank, which is on the OFAC SDN list.',
    expect: { OFAC: 'CONTROL INDICATED, PERCENTAGE UNKNOWN', UK: 'NO LISTING FOUND', EU: 'NO LISTING FOUND' },
  },
  {
    lei: '25490048BWQX1WZUAN47', name: 'NATIONAL INDEMNITY COMPANY', country: 'United States',
    why: 'A clean chain: consolidated by Berkshire Hathaway, with no listing anywhere in it.',
    expect: { OFAC: 'NO LISTING FOUND', UK: 'NO LISTING FOUND', EU: 'NO LISTING FOUND' },
  },
];
