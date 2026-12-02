import { examples } from './examples';

const VERDICT_SAMPLES = [
  '01517853', '01573317', '01689568', '02824078', '03818292', '05716547', '10430636', '13287342', '13337949', '01295372',
  '02831201', '08311287', '08336970', '12640220', '04218020', '04735023', '06414048', '06991327', '03356589',
];

export const portfolioSamples: string[] = [...new Set([...examples.map((example) => example.number), ...VERDICT_SAMPLES])].slice(0, 25);
