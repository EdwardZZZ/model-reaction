import { createModel } from 'model-reaction';
import { identityFields } from './identity-schema.js';
import { orderFields } from './order-schema.js';

const businessSchema = {
  ...identityFields,
  ...orderFields,
};

export function createBusinessModel() {
  return createModel(businessSchema);
}

export type BusinessModel = ReturnType<typeof createBusinessModel>;
export type BusinessData = BusinessModel['data'];
