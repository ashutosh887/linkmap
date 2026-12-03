import type { SiteMeta } from './types';
import { ofac50 } from './measured';

export const site = {
  name: 'LinkMap',
  tagline: `Ownership and sanctions screening of UK companies for compliance analysts. A list lookup finds ${ofac50.listed} of the ${ofac50.confirmed} companies that the OFAC 50% rule blocks through listed companies. LinkMap finds all ${ofac50.confirmed}.`,
  repoUrl: 'https://github.com/ashutosh887/linkmap',
  liveUrl: 'https://trylinkmap.vercel.app',
  disclaimer: 'Not legal advice. LinkMap gives a compliance analyst leads to review, and you can re-run every line.',
  relateNote: 'Built on Relate, the embedded Cypher graph database.',
  licence: 'MIT',
  hackathon: 'Relate by Neo4j Hackathon',
} satisfies SiteMeta;
