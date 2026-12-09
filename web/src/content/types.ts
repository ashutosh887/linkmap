export interface Link {
  label: string;
  to: string;
}

export interface Hero {
  title: string;
  lede: string;
  demo: { number: string; name: string; text: string };
  headline: string;
  primary: Link;
  secondary: Link;
  searchLabel: string;
  searchPlaceholder: string;
  examplesLead: string;
}

export type FeatureIcon =
  | 'graph'
  | 'scale'
  | 'clock'
  | 'file'
  | 'search'
  | 'terminal'
  | 'shield'
  | 'database';

export interface Feature {
  id: string;
  title: string;
  body: string;
  icon: FeatureIcon;
  to?: string;
  action?: string;
  around?: boolean;
  relateFeature?: string;
  measured?: { value: string; label: string };
  source?: ResultSource;
}

export interface ResultSource {
  script: string;
  file: string;
}

export type ResultGroup = 'headline' | 'coverage' | 'performance' | 'parity';

export interface Result {
  id: string;
  group: ResultGroup;
  label: string;
  value: string;
  detail: string;
  source: ResultSource;
}

export interface SchemaCount {
  name: string;
  kind: 'node' | 'relationship';
  count: number;
  description: string;
}

export interface TryStep {
  text: string;
  command?: string;
}

export interface TryWay {
  id: 'browser' | 'cli' | 'mcp';
  title: string;
  summary: string;
  steps: TryStep[];
}

export interface DataSource {
  id: string;
  name: string;
  publisher: string;
  url: string;
  licence: string;
  licenceUrl: string;
  snapshot: string;
  usedFor: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface HowItWorksSection {
  id: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
  code?: string;
}

export interface SiteMeta {
  name: string;
  tagline: string;
  repoUrl: string;
  liveUrl: string;
  disclaimer: string;
  relateNote: string;
  licence: string;
  hackathon: string;
}

export interface ExampleCompany {
  number: string;
  name: string;
  chip: string;
  story: string;
}

export interface RelateSurface {
  id: string;
  title: string;
  why: string;
  language: 'bash' | 'json' | 'cypher';
  code: string;
}

export interface Limit {
  title: string;
  body: string;
  source?: string;
}

export interface StoreFacts {
  name: string;
  url: string;
  mode: string;
  bytes: number;
  sizeLabel: string;
  sha256: string;
  where: string;
  snapshot: string;
  relateVersion: string;
  note: string;
}

export interface Problem {
  title: string;
  body: string;
  number: { value: string; label: string };
  source: ResultSource;
}

export interface SiteContent {
  site: SiteMeta;
  hero: Hero;
  features: Feature[];
  results: Result[];
  schemaCounts: SchemaCount[];
  tryItThreeWays: TryWay[];
  dataSources: DataSource[];
  faq: FaqItem[];
  howItWorks: HowItWorksSection[];
  problems: Problem[];
  limits: Limit[];
  storeFacts: StoreFacts;
  relateUsage: RelateSurface[];
  examples: ExampleCompany[];
}

export interface OpenInStep {
  text: string;
  command?: string;
}

export interface McpQuestion {
  question: string;
  calls: number;
  answer: string;
}

export interface OpenInNeo4j {
  steps: OpenInStep[];
  facts: { value: string; label: string; source: string }[];
  shots: { src: string; alt: string; width: number; height: number }[];
  caveats: string[];
  source: ResultSource;
}

export interface OpenInMcp {
  command: string;
  tools: { name: string; what: string }[];
  questions: McpQuestion[];
  writeAttempt: string;
  skill: { command: string; note: string };
  source: ResultSource;
}
