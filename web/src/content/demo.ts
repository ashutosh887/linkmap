import identity from '../../../facts/identity.json';
import { formatCompanyName } from '../lib/companyName';

export const DEMO_COMPANY = identity.demo_company.number;
export const DEMO_NAME = formatCompanyName(identity.demo_company.name);
