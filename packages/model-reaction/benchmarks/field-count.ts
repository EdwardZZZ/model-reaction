import { performance } from 'node:perf_hooks';
import { createModel, type Model } from '../src';

async function measureWrites(fieldCount: number): Promise<number> {
    const schema: Model<Record<string, number>> = {};
    for (let i = 0; i < fieldCount; i++) {
        schema[`field${i}`] = { type: 'number', default: 0 };
    }
    const model = createModel<Record<string, number>>(schema);
    let value = 0;
    const samples: number[] = [];
    try {
        for (let round = 0; round <= 5; round++) {
            const start = performance.now();
            for (let i = 0; i < 1000; i++) await model.setField('field0', ++value);
            if (round > 0) samples.push(performance.now() - start);
        }
    } finally {
        model.dispose();
    }
    return samples.sort((a, b) => a - b)[2]!;
}

async function main() {
    console.log('1,000 sequential writes to one field without validators or subscribers (median of 5 runs)');
    for (const width of [10, 100, 1000]) {
        console.log(`${width} fields: ${(await measureWrites(width)).toFixed(2)} ms`);
    }
}

void main();
