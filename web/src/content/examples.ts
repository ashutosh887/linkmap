import type { ExampleCompany } from './types';

export const heroExamples = [
  { number: '13645992', name: 'Zhong Yun LTD', outcome: 'Blocked by OFAC through two owners. Neither company is on a list.' },
  { number: '01965149', name: 'Chelsea Football Club Limited', outcome: "Roman Abramovich's company held it until 81 days after the UK listed him." },
  { number: '01959090', name: 'Dyson Technology Limited', outcome: 'The register names a company. LinkMap walks two more up to Sir James Dyson.' },
] as const;

export const examples = [
  { number: '01959090', name: 'Dyson Technology Limited', chip: 'Owned through a chain', story: 'The register page names one owner, DYSON UK HOLDINGS LIMITED. Through DYSON UK GROUP LIMITED, Sir James Dyson holds 42.19-100% (confirmed). GLEIF names WEYBOURNE HOLDINGS PTE. LTD. in Singapore as the ultimate parent, which the register chain does not show.' },
  { number: '01965149', name: 'Chelsea Football Club Limited', chip: 'Stake sold after designation', story: 'LinkMap walks four companies from CHELSEA FC HOLDINGS LIMITED up to 22 HOLDCO LIMITED. FORDSTAM LIMITED, owned by Mr Roman Abramovich, held 75-100% until 2022-05-30, 81 days after the UK designated Roman Arkadyevich ABRAMOVICH on 2022-03-10. A name match and a divestment to review.' },
  { number: '13287342', name: 'Nord Gold PLC', chip: 'Listed, and owned by a listed person', story: 'The company is on the OFAC and UK lists itself. Mrs Marina Aleksandrovna Mordashova holds 50-75%, and her name and birth month and year match her OFAC entry, so the OFAC 50% rule blocks it through her too. A match to review, never an identity.' },
  { number: '02772297', name: 'NIOC International Affairs (London)', chip: 'Owned by a listed company', story: 'National Iranian Oil Company holds 75-100% and is on the OFAC list, so the 50% rule blocks the London company through its parent as well as by its own listing.' },
  { number: '10695706', name: 'Polyus Finance PLC', chip: 'Possibly blocked', story: 'Joint Stock Company "Polyus Krasnoyarsk" is on the OFAC list and holds 25-50%. The register gives a band, so the confirmed stake is 25% and only the upper bound reaches 50%: possibly blocked, for an analyst to review.' },
  { number: '01672070', name: 'Jaguar Land Rover Limited', chip: 'Foreign parent, through its LEI', story: 'The register chain stops at JAGUAR LAND ROVER HOLDINGS LIMITED, so the memo says INCOMPLETE. Through the LEI, GLEIF names TATA MOTORS PASSENGER VEHICLES LIMITED in India as the ultimate parent, shown as a control path, never a share.' },
  { number: '13645992', name: 'Zhong Yun LTD', chip: 'Blocked, on no list', story: 'HENG YU ZHU GROUP CO LTD holds 75-100% and is on no list. Mr Zhongbiao Zhu holds 75-100% of it, and his name and birth month and year match an OFAC entry, so both companies are blocked under the 50% rule. A match to review, never an identity.' },
] satisfies ExampleCompany[];
