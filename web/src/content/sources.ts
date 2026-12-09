import type { DataSource } from './types';
import { store } from './measured';

const ogl = 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/';

export const dataSources = [
  {
    id: 'psc',
    name: 'Companies House PSC snapshot',
    publisher: 'Companies House',
    url: 'https://download.companieshouse.gov.uk/en_pscdata.html',
    licence: 'Open Government Licence v3.0',
    licenceUrl: ogl,
    snapshot: store.snapshot,
    usedFor: 'Ownership, control, statements, super-secure records and exemptions, including ceased owners.',
  },
  {
    id: 'basic',
    name: 'Companies House BasicCompanyData',
    publisher: 'Companies House',
    url: 'https://download.companieshouse.gov.uk/en_output.html',
    licence: 'Open Government Licence v3.0',
    licenceUrl: ogl,
    snapshot: 'December 2026',
    usedFor: 'Company names, numbers and status.',
  },
  {
    id: 'ofac',
    name: 'OFAC Specially Designated Nationals (SDN) list and aliases',
    publisher: 'US Treasury, OFAC',
    url: 'https://sanctionslistservice.ofac.treas.gov/',
    licence: 'US government work, public domain',
    licenceUrl: 'https://sanctionslistservice.ofac.treas.gov/',
    snapshot: `Downloaded ${store.snapshot}`,
    usedFor: 'Listed parties for the OFAC 50% rule.',
  },
  {
    id: 'uk',
    name: 'UK Sanctions List',
    publisher: 'FCDO',
    url: 'https://www.gov.uk/government/publications/the-uk-sanctions-list',
    licence: 'Open Government Licence v3.0, assumed, because the page gives no separate licence for the data files',
    licenceUrl: ogl,
    snapshot: 'Report date 01-Dec-2026',
    usedFor: 'Listed parties and designation dates for the UK owned or controlled test.',
  },
  {
    id: 'ofsi',
    name: 'OFSI financial sanctions general guidance, section 4',
    publisher: 'OFSI',
    url: 'https://www.gov.uk/government/publications/financial-sanctions-general-guidance/uk-financial-sanctions-general-guidance',
    licence: 'Open Government Licence v3.0',
    licenceUrl: ogl,
    snapshot: 'Quoted in part',
    usedFor: 'The UK test: more than 50%, not aggregated across designated persons, plus a control limb.',
  },
] satisfies DataSource[];
