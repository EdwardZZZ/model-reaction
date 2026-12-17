import type { FieldSchema } from 'model-reaction';

export const orderFields = {
  lines: { type: 'array', default: [{ sku: 'book', qty: 1 }] },
} satisfies Record<string, FieldSchema>;
