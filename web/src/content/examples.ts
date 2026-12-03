import type { ExampleCompany } from './types';

export const heroExamples = [
  { number: '13645992', name: 'Zhong Yun Ltd', outcome: 'Blocked by OFAC through two owners. Neither company is on a list.' },
  { number: '01544410', name: 'CEVA Ground Logistics UK', outcome: "Russian Railways' stake ended 14 days after the UK listed it." },
  { number: '07387595', name: '32 Dental Care', outcome: 'The register names a company. LinkMap finds the two people behind it.' },
] as const;

export const examples = [
  { number: '07387595', name: '32 Dental Care', chip: 'Owned through a chain', story: 'The register page shows one owner, FAROOQ HOLDINGS LIMITED. Through it, Mr Muhammad Farooq holds 37.5-75% (confirmed) and Mrs Ayeshah Waheed 18.75-50% (possible).' },
  { number: '13645992', name: 'Zhong Yun Ltd', chip: 'Blocked, on no list', story: 'HENG YU ZHU GROUP CO LTD holds 75-100% and is on no list. Mr Zhongbiao Zhu holds 75-100% of it, and his name and birth month and year match an OFAC entry, so both companies are blocked under the 50% rule. A match to review, never an identity.' },
  { number: '16268871', name: 'Atlas UK Investments', chip: 'Control path', story: 'No chain of stakes reaches a person. Atlas Holding GmbH has significant influence, which the memo shows as a control path and does not multiply into a share.' },
  { number: '01126618', name: 'Bank Saderat PLC', chip: 'Listed directly', story: 'The company itself is on the OFAC list. The memo shows the register above it and finds no listed party holding a stake in it.' },
  { number: '01544410', name: 'CEVA Ground Logistics UK', chip: 'Stake sold after designation', story: 'JSC Russian Railways held 75-100% from 2016-04-06 and was designated by the UK on 2022-03-24. Its stake ceased on 2022-04-07, 14 days later, and CMA CGM S.A. is the 75-100% owner now. A divestment to review.' },
  { number: '08539171', name: 'Posh Dinosaur Productions', chip: 'Register red flag', story: 'Mr Michael James Dean holds 75-100%. The company states that the steps to find its registrable person are not yet completed, since 2017-06-20.' },
] satisfies ExampleCompany[];
