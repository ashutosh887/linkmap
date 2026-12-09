import type { SiteMeta } from './types';
import identity from '../../../facts/identity.json';
import { ofac50 } from './measured';

export const site = {
  name: identity.name,
  tagline: `Ownership and sanctions screening of UK companies, for compliance analysts. A list lookup finds ${ofac50.listed} of ${ofac50.confirmed} OFAC-blocked companies. LinkMap finds all ${ofac50.confirmed}.`,
  repoUrl: identity.repo_url,
  liveUrl: identity.live_url,
  disclaimer: identity.disclaimer,
  relateNote: identity.relate_note,
  licence: identity.licence,
  hackathon: identity.hackathon,
} satisfies SiteMeta;
