import { dataSources as dataSourcesData } from './sources';
import { examples as examplesData } from './examples';
import { faq as faqData } from './faq';
import { features as featuresData } from './features';
import { hero as heroData } from './hero';
import { howItWorks as howItWorksData } from './how-it-works';
import { limits as limitsData } from './limits';
import { problems as problemsData } from './problems';
import { relateUsage as relateUsageData } from './relate-usage';
import { results as resultsData } from './results';
import { schemaCounts as schemaCountsData, storeFacts as storeFactsData } from './schema';
import { site as siteData } from './site';
import { tryItThreeWays as tryItThreeWaysData } from './try-it';
import type { SiteContent } from './types';

export type * from './types';

export const content: SiteContent = {
  site: siteData,
  hero: heroData,
  features: featuresData,
  results: resultsData,
  schemaCounts: schemaCountsData,
  tryItThreeWays: tryItThreeWaysData,
  dataSources: dataSourcesData,
  faq: faqData,
  howItWorks: howItWorksData,
  problems: problemsData,
  limits: limitsData,
  storeFacts: storeFactsData,
  relateUsage: relateUsageData,
  examples: examplesData,
};

export const site: SiteContent['site'] = siteData;
export const hero: SiteContent['hero'] = heroData;
export const features: SiteContent['features'] = featuresData;
export const results: SiteContent['results'] = resultsData;
export const schemaCounts: SiteContent['schemaCounts'] = schemaCountsData;
export const tryItThreeWays: SiteContent['tryItThreeWays'] = tryItThreeWaysData;
export const dataSources: SiteContent['dataSources'] = dataSourcesData;
export const faq: SiteContent['faq'] = faqData;
export const howItWorks: SiteContent['howItWorks'] = howItWorksData;
export const problems: SiteContent['problems'] = problemsData;
export const limits: SiteContent['limits'] = limitsData;
export const storeFacts: SiteContent['storeFacts'] = storeFactsData;
export const relateUsage: SiteContent['relateUsage'] = relateUsageData;
export const examples: SiteContent['examples'] = examplesData;
