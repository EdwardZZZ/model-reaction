import { createModel, Model, ModelOptions, Reaction, SKIP_REACTION } from '../index';
import { ReactionSystem } from '../reaction/reaction-system';
import { ModelManager } from '../core/model-manager';
import { PendingTasks } from '../core/pending-tasks';

describe('ReactionSystem - via createModel', () => {
    beforeEach(() => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        jest.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('triggers reactions when dependent fields change', async () => {
        interface ReactionSchema {
            firstName: string;
            lastName: string;
            fullName: string;
        }
        const schema: Model<ReactionSchema> = {
            firstName: { type: 'string', default: '' },
            lastName: { type: 'string', default: '' },
            fullName: {
                type: 'string',
                default: '',
                reaction: {
                    fields: ['firstName', 'lastName'],
                    computed: (values) =>
                        `${values.firstName} ${values.lastName}`,
                },
            },
        };
        const model = createModel<ReactionSchema>(schema);
        await model.setField('firstName', 'John');
        await model.setField('lastName', 'Doe');
        await model.settled();
        expect(model.getField('fullName')).toBe('John Doe');
        model.dispose();
    });

    test('runs a shared reaction definition once for each target field', async () => {
        const sharedReaction: Reaction = {
            fields: ['source'],
            computed: (values) => values.source * 2,
        };
        const model = createModel(
            {
                source: { type: 'number' as const, default: 1 },
                left: {
                    type: 'number' as const,
                    default: 0,
                    reaction: sharedReaction,
                },
                right: {
                    type: 'number' as const,
                    default: 0,
                    reaction: sharedReaction,
                },
            },
            { debounceReactions: 5 }
        );

        await model.setField('source', 3);
        await model.settled();

        expect(model.getField('left')).toBe(6);
        expect(model.getField('right')).toBe(6);
        model.dispose();
    });

    test('runs an initial reaction pass so derived fields reflect defaults', async () => {
        interface ReactionSchema {
            firstName: string;
            lastName: string;
            fullName: string;
        }
        const schema: Model<ReactionSchema> = {
            firstName: { type: 'string', default: 'Ada' },
            lastName: { type: 'string', default: 'Lovelace' },
            fullName: {
                type: 'string',
                default: '',
                reaction: {
                    fields: ['firstName', 'lastName'],
                    computed: (v) => `${v.firstName} ${v.lastName}`.trim(),
                },
            },
        };
        const model = createModel<ReactionSchema>(schema);
        // Without any user interaction, the derived field is computed from the
        // seeded defaults rather than left at its own empty default.
        await model.settled();
        expect(model.getField('fullName')).toBe('Ada Lovelace');
        model.dispose();
    });

    test('initial reaction pass cascades through a multi-layer chain', async () => {
        // first/last -> full -> greeting. The second layer must see the
        // committed `full` (not its empty default), so greeting derives fully.
        interface S {
            first: string;
            last: string;
            full: string;
            greeting: string;
        }
        const schema: Model<S> = {
            first: { type: 'string', default: 'Ada' },
            last: { type: 'string', default: 'Lovelace' },
            full: {
                type: 'string',
                default: '',
                reaction: {
                    fields: ['first', 'last'],
                    computed: (v) => `${v.first} ${v.last}`.trim(),
                },
            },
            greeting: {
                type: 'string',
                default: '',
                reaction: {
                    fields: ['full'],
                    computed: (v) =>
                        v.full ? `Hello, ${v.full}!` : 'Hello, stranger!',
                },
            },
        };
        const model = createModel<S>(schema);
        await model.settled();
        expect(model.getField('full')).toBe('Ada Lovelace');
        expect(model.getField('greeting')).toBe('Hello, Ada Lovelace!');
        model.dispose();
    });

    test('no initial reaction when a derived field has no default dependencies', async () => {
        interface S {
            source: string;
            mirror: string;
        }
        // `source` has no default, so nothing is seeded for it; the reaction
        // must not fire at construction (mirror keeps its own default).
        const schema: Model<S> = {
            source: { type: 'string' },
            mirror: {
                type: 'string',
                default: 'untouched',
                reaction: {
                    fields: ['source'],
                    computed: (v) => v.source,
                },
            },
        };
        const model = createModel<S>(schema);
        await model.settled();
        expect(model.getField('mirror')).toBe('untouched');
        model.dispose();
    });

    test('does not initialize or trigger reactions with no dependencies', async () => {
        const computed = jest.fn(() => 9);
        const action = jest.fn();
        const model = createModel({
            source: { type: 'number', default: 1 },
            target: {
                type: 'number',
                default: 7,
                reaction: { fields: [], computed, action: [action] },
            },
        }, { debounceReactions: 5 });
        try {
            await model.settled();
            await model.setField('source', 2);
            await model.settled();
            expect(model.data).toEqual({ source: 2, target: 7 });
            expect(computed).not.toHaveBeenCalled();
            expect(action).not.toHaveBeenCalled();
        } finally {
            model.dispose();
        }
    });

    test.each(['toString', 'constructor', '__proto__'])(
        'computes and propagates through the own host key %s',
        async (field) => {
            const action = jest.fn();
            const schema: Model = {
                source: { type: 'number', default: 1 },
                [field]: {
                    type: 'number',
                    default: 0,
                    reaction: {
                        fields: ['source'],
                        computed: ({ source }) => source * 2,
                        action: [action],
                    },
                },
                downstream: {
                    type: 'number',
                    default: 0,
                    reaction: {
                        fields: [field],
                        computed: (values) => values[field] + 1,
                    },
                },
            };
            const model = createModel(schema);
            try {
                await model.settled();
                expect(model.data).toEqual({ source: 1, [field]: 2, downstream: 3 });
                expect(action).toHaveBeenCalledTimes(1);
                await model.setField('source', 3);
                await model.settled();
                expect(model.data).toEqual({ source: 3, [field]: 6, downstream: 7 });
                expect(action).toHaveBeenCalledTimes(2);
                expect(model.validationErrors[field]).toEqual([]);
            } finally {
                model.dispose();
            }
        }
    );

    test('emits reaction error and stores it under the computed field', async () => {
        interface S {
            input: string;
            output: string;
        }
        const schema: Model<S> = {
            input: { type: 'string', default: '' },
            output: {
                type: 'string',
                default: '',
                reaction: {
                    fields: ['input'],
                    computed: (values) => {
                        if (values.input === 'error') {
                            throw new Error('Computation error');
                        }
                        return values.input.toUpperCase();
                    },
                },
            },
        };
        const model = createModel<S>(schema);

        await model.setField('input', 'error');
        await model.settled();

        // The failure is recorded under the field the reaction computes,
        // reachable via validationErrors[field] (not a hidden key).
        expect(model.validationErrors).toHaveProperty('output');
        expect(
            model.validationErrors?.output?.[0]?.message
        ).toContain('Computation error');
        expect(model.validationErrors).not.toHaveProperty('__reactions');
        model.dispose();
    });

    test('detects invalid (non-existent) dependent fields', async () => {
        interface S {
            validField: string;
            invalidField: string;
        }
        const schema: Model<S> = {
            validField: { type: 'string', default: 'valid' },
            invalidField: {
                type: 'string',
                default: '',
                reaction: {
                    fields: ['validField', 'nonexistentField'],
                    computed: (values) =>
                        values.validField + (values.nonexistentField || ''),
                },
            },
        };
        const model = createModel<S>(schema);
        const depErrors: Array<{ field?: string; message: string }> = [];
        model.on('dependency:error', (error) => depErrors.push(error));

        await model.setField('validField', 'test');
        await model.settled();

        expect(depErrors).toContainEqual(
            expect.objectContaining({
                field: 'invalidField',
                message:
                    'Dependency field nonexistentField is not defined',
            })
        );
        model.dispose();
    });

    test('detects circular dependencies', async () => {
        interface S {
            fieldA: number;
            fieldB: number;
        }
        const schema: Model<S> = {
            fieldA: {
                type: 'number',
                default: 0,
                reaction: {
                    fields: ['fieldB'],
                    computed: (v) => v.fieldB + 1,
                },
            },
            fieldB: {
                type: 'number',
                default: 0,
                reaction: {
                    fields: ['fieldA'],
                    computed: (v) => v.fieldA + 1,
                },
            },
        };

        const model = createModel<S>(schema);
        const reactionErrors: Array<{ code: string; message: string }> = [];
        model.on('reaction:error', (error) => reactionErrors.push(error));

        await model.setField('fieldA', 1);
        await model.settled();

        expect(reactionErrors).toContainEqual(
            expect.objectContaining({
                code: 'circular_dependency',
                message: expect.stringContaining(
                    'Circular dependency detected'
                ),
            })
        );
        model.dispose();
    });

    test('legitimate undefined value in dep does NOT trigger DEPENDENCY_ERROR', async () => {
        interface S {
            source: any;
            mirror: any;
        }
        const schema: Model<S> = {
            source: { type: 'string' },
            mirror: {
                type: 'string',
                reaction: {
                    fields: ['source'],
                    computed: (deps) => deps.source ?? 'fallback',
                },
            },
        };
        const model = createModel<S>(schema);
        const depErrors: string[] = [];
        model.on('dependency:error', (error) => {
            depErrors.push(error.message);
        });

        await model.setField('source', undefined);
        await model.settled();

        expect(depErrors).toHaveLength(0);
        model.dispose();
    });

    test.each([0, 1, 2])('rejects reaction arrays of length %i before initialization', (length) => {
        const readDefault = jest.fn(() => 1);
        const computed = jest.fn(() => 2);
        const timeout = jest.spyOn(globalThis, 'setTimeout');
        const schema: Model = {
            source: { type: 'number', get default() { return readDefault(); } },
            derived: { type: 'number', reaction: { fields: ['source'], computed } },
            target: {
                type: 'number',
                // @ts-expect-error test JavaScript callers bypassing the public type
                reaction: Array.from({ length }, () => ({ fields: ['source'], computed })),
            },
        };
        try {
            expect(() => createModel(schema, { debounceReactions: 5 })).toThrow(TypeError);
            expect(() => createModel(schema)).toThrow(/target.*single reaction/);
            expect(readDefault).not.toHaveBeenCalled();
            expect(computed).not.toHaveBeenCalled();
            expect(timeout).not.toHaveBeenCalled();
        } finally {
            timeout.mockRestore();
        }
    });

    test.each([0, 5])(
        'does not fall back to an earlier in-flight write when the latest is invalid (debounce: %s)',
        async (debounceReactions) => {
            const action = jest.fn();
            let release!: (valid: boolean) => void;
            let signalFirst!: () => void;
            let signalLast!: () => void;
            const first = new Promise<void>((resolve) => { signalFirst = resolve; });
            const last = new Promise<void>((resolve) => { signalLast = resolve; });
            const gate = new Promise<boolean>((resolve) => { release = resolve; });
            const downstreamComputed = jest.fn(({ target }) => target * 2);
            const model = createModel({
                source: { type: 'number' },
                target: {
                    type: 'number',
                    default: 10,
                    validator: [{
                        type: 'positive',
                        message: 'must be positive',
                        validate: (value) => {
                            if (value === 1) {
                                signalFirst();
                                return gate;
                            }
                            signalLast();
                            return value > 0;
                        },
                    }],
                    reaction: {
                        fields: ['source'], computed: ({ source }) => source, action: [action],
                    },
                },
                downstream: {
                    type: 'number',
                    default: 20,
                    reaction: { fields: ['target'], computed: downstreamComputed },
                },
            }, { debounceReactions });
            const changes = jest.fn();
            model.subscribe((data) => data.target, changes);
            try {
                await model.setField('source', 1);
                await first;
                await model.setField('source', -1);
                await last;
                release(true);
                await model.settled();
                expect(model.getField('target')).toBe(10);
                expect(model.getDirtyData()).toEqual({ target: -1 });
                expect(model.validationErrors.target).toEqual([
                    { field: 'target', rule: 'positive', message: 'must be positive' },
                ]);
                expect(model.getField('downstream')).toBe(20);
                expect(downstreamComputed).not.toHaveBeenCalled();
                expect(changes).not.toHaveBeenCalled();
                expect(action).not.toHaveBeenCalled();
            } finally {
                release(true);
                model.dispose();
            }
        }
    );

    test('reactions on different fields trigger only relevant ones', async () => {
        const spy1 = jest.fn();
        const spy2 = jest.fn();

        interface Schema {
            dep1: string;
            dep2: string;
            target: string;
            other: string;
        }
        const schema: Model<Schema> = {
            dep1: { type: 'string', default: 'a' },
            dep2: { type: 'string', default: 'b' },
            target: {
                type: 'string',
                default: '',
                reaction: {
                    fields: ['dep1'],
                    computed: (values) => {
                        spy1();
                        return values.dep1;
                    },
                },
            },
            other: {
                type: 'string',
                default: '',
                reaction: {
                    fields: ['dep2'],
                    computed: (values) => {
                        spy2();
                        return values.dep2;
                    },
                },
            },
        };

        const model = createModel<Schema>(schema);
        // Defaults now fire an initial reaction pass at construction; wait for
        // it and clear the spies so this test measures only the change below.
        await model.settled();
        spy1.mockClear();
        spy2.mockClear();

        await model.setField('dep1', 'changed');
        await model.settled();

        expect(spy1).toHaveBeenCalled();
        expect(spy2).not.toHaveBeenCalled();
        expect(model.getField('target')).toBe('changed');
        model.dispose();
    });

    test('setFields triggers depending reaction only once', async () => {
        const reactionFn = jest.fn(
            (deps: Record<string, any>) => deps.a + deps.b
        );
        interface Schema {
            a: number;
            b: number;
            c: number;
        }
        const schema: Model<Schema> = {
            a: { type: 'number', default: 0 },
            b: { type: 'number', default: 0 },
            c: {
                type: 'number',
                default: 0,
                reaction: {
                    fields: ['a', 'b'],
                    computed: reactionFn,
                },
            },
        };
        const model = createModel<Schema>(schema);
        await model.settled();
        reactionFn.mockClear();

        await model.setFields({ a: 1, b: 2 });
        await model.settled();

        expect(reactionFn).toHaveBeenCalledTimes(1);
        expect(model.getField('c')).toBe(3);
        model.dispose();
    });

    test('setFields tracks only the real dependency path for cascaded reactions', async () => {
        interface Schema {
            a: number;
            b: number;
            c: number;
        }
        const model = createModel<Schema>({
            a: { type: 'number', default: 0 },
            b: {
                type: 'number',
                default: 0,
                reaction: {
                    fields: ['a'],
                    computed: ({ a }) => a + 1,
                },
            },
            c: {
                type: 'number',
                default: 0,
                reaction: {
                    fields: ['b'],
                    computed: ({ b }) => b * 2,
                },
            },
        });
        await model.settled();

        await model.setFields({ a: 2, c: 99 });
        await model.settled();

        expect(model.getField('b')).toBe(3);
        expect(model.getField('c')).toBe(6);
        model.dispose();
    });

    test('setFields fires reactions only for fields that actually changed', async () => {
        const aReaction = jest.fn((deps: Record<string, any>) => deps.a);
        const bAction = jest.fn();
        interface Schema {
            a: number;
            b: number;
            mirrorA: number;
            mirrorB: number;
        }
        const schema: Model<Schema> = {
            a: { type: 'number', default: 1 },
            b: { type: 'number', default: 2 },
            mirrorA: {
                type: 'number',
                default: 0,
                reaction: { fields: ['a'], computed: aReaction },
            },
            mirrorB: {
                type: 'number',
                default: 0,
                reaction: {
                    fields: ['b'],
                    computed: (deps) => deps.b,
                    action: [bAction],
                },
            },
        };
        const model = createModel<Schema>(schema);
        await model.settled();
        aReaction.mockClear();
        bAction.mockClear();

        // `b` is set to its current value → not a real change. Its reaction's
        // action must not fire, while `a` (a real change) still reacts.
        await model.setFields({ a: 10, b: 2 });
        await model.settled();

        expect(aReaction).toHaveBeenCalledTimes(1);
        expect(bAction).not.toHaveBeenCalled();
        expect(model.getField('mirrorA')).toBe(10);
        model.dispose();
    });

    test('does not run reaction action when computed value fails validation', async () => {
        const action = jest.fn();
        interface Schema {
            source: string;
            target: string;
        }
        const schema: Model<Schema> = {
            source: { type: 'string', default: 'valid' },
            target: {
                type: 'string',
                default: 'valid',
                validator: [
                    {
                        type: 'minLength',
                        message: 'Target must have at least 3 characters',
                        validate: (value) =>
                            typeof value === 'string' && value.length >= 3,
                    },
                ],
                reaction: {
                    fields: ['source'],
                    computed: (deps) => deps.source,
                    action: [action],
                },
            },
        };
        const model = createModel<Schema>(schema);
        await model.settled();
        action.mockClear();

        await model.setField('source', 'no');
        await model.settled();

        expect(model.getField('target')).toBe('valid');
        expect(model.getDirtyData()).toHaveProperty('target', 'no');
        expect(action).not.toHaveBeenCalled();
        model.dispose();
    });

    test('validates a computed writeback against its transformed candidate snapshot', async () => {
        const needsApproval = jest.fn((data: Record<string, any>) => data.total > 100);
        const isApproved = jest.fn((_value: number, data?: Record<string, any>) => data?.approved === true);
        const action = jest.fn();
        const model = createModel({
            subtotal: { type: 'number', default: 100 },
            approved: { type: 'boolean', default: false },
            total: {
                type: 'number',
                default: 0,
                transform: (subtotal) => subtotal + 10,
                validator: [{
                    type: 'approval', message: 'Approval required',
                    condition: needsApproval, validate: isApproved,
                }],
                reaction: {
                    fields: ['subtotal', 'approved'],
                    computed: ({ subtotal }) => subtotal,
                    action: [action],
                },
            },
        });
        try {
            await model.settled();
            expect(model.getField('total')).toBe(0);
            expect(model.getDirtyData()).toEqual({ total: 110 });
            expect(action).not.toHaveBeenCalled();
            const snapshot = needsApproval.mock.calls[0]![0];
            expect(snapshot).toEqual({ subtotal: 100, approved: false, total: 110 });
            expect(Object.isFrozen(snapshot)).toBe(true);
            expect(isApproved).toHaveBeenCalledWith(110, snapshot);
            expect(isApproved.mock.calls[0]![1]).toBe(snapshot);

            await model.setField('approved', true);
            await model.settled();
            expect(model.getField('total')).toBe(110);
            expect(model.getDirtyData()).toEqual({});
            expect(action).toHaveBeenCalledTimes(1);
        } finally {
            model.dispose();
        }
    });

    test('validateAll fires reactions only for fields that commit a change', async () => {
        const action = jest.fn();
        interface Schema {
            source: string;
            mirror: string;
        }
        const schema: Model<Schema> = {
            source: { type: 'string', default: 'stable' },
            mirror: {
                type: 'string',
                default: '',
                reaction: {
                    fields: ['source'],
                    computed: (deps) => deps.source,
                    action: [action],
                },
            },
        };
        const model = createModel<Schema>(schema);
        await model.settled();
        action.mockClear();

        // Nothing is dirty and no value changes → validateAll must not
        // re-fire the reaction action for unchanged fields.
        await model.validateAll();
        await model.settled();

        expect(action).not.toHaveBeenCalled();
        model.dispose();
    });

    test('async race in setField: latest value wins, intermediate reactions converge', async () => {
        interface Schema {
            field: string;
        }
        const schema: Model<Schema> = {
            field: {
                type: 'string',
                validator: [
                    {
                        type: 'async',
                        validate: async (val: any) => {
                            if (val === 'slow') {
                                await new Promise((resolve) =>
                                    setTimeout(resolve, 50)
                                );
                                return true;
                            }
                            if (val === 'fast') {
                                await new Promise((resolve) =>
                                    setTimeout(resolve, 10)
                                );
                                return true;
                            }
                            return true;
                        },
                        message: 'error',
                    },
                ],
                default: '',
            },
        };
        const model = createModel<Schema>(schema);

        const p1 = model.setField('field', 'slow');
        const p2 = model.setField('field', 'fast');

        await Promise.all([p1, p2]);
        await model.settled();

        expect(model.getField('field')).toBe('fast');
        model.dispose();
    });
});

describe('ReactionSystem - settled() waits for chained reactions and async actions', () => {
    test('settled() should not resolve until chained reactions finish (no debounce)', async () => {
        interface S {
            a: number;
            b: number;
            c: number;
        }
        const schema: Model<S> = {
            a: { type: 'number', default: 0 },
            b: {
                type: 'number',
                default: 0,
                reaction: {
                    fields: ['a'],
                    computed: (deps) => deps.a + 1,
                },
            },
            c: {
                type: 'number',
                default: 0,
                reaction: {
                    fields: ['b'],
                    computed: (deps) => deps.b + 1,
                },
            },
        };

        const model = createModel<S>(schema, { debounceReactions: 0 });

        await model.setField('a', 10);
        await model.settled();

        expect(model.getField('b')).toBe(11);
        expect(model.getField('c')).toBe(12);
        model.dispose();
    });

    test('SKIP_REACTION bypasses validation, commit, action, and downstream reactions', async () => {
        const targetValidator = jest.fn(() => true);
        const targetComputed = jest.fn((): typeof SKIP_REACTION => SKIP_REACTION);
        const targetAction = jest.fn();
        const downstreamComputed = jest.fn(() => 'updated');
        const targetSubscriber = jest.fn();
        const reactionError = jest.fn();
        interface S {
            source: string;
            target: string;
            downstream: string;
        }
        const model = createModel<S>({
            source: { type: 'string' },
            target: {
                type: 'string',
                default: 'initial',
                validator: [
                    {
                        type: 'test',
                        message: 'invalid',
                        validate: targetValidator,
                    },
                ],
                reaction: {
                    fields: ['source'],
                    computed: targetComputed,
                    action: [targetAction],
                },
            },
            downstream: {
                type: 'string',
                default: 'downstream-initial',
                reaction: {
                    fields: ['target'],
                    computed: downstreamComputed,
                },
            },
        });
        model.subscribe((data) => data.target, targetSubscriber);
        model.on('reaction:error', reactionError);

        await model.setField('source', 'update');
        await model.settled();

        expect(targetComputed).toHaveBeenCalledWith({ source: 'update' });
        expect(model.getField('target')).toBe('initial');
        expect(model.getField('downstream')).toBe('downstream-initial');
        expect(targetValidator).not.toHaveBeenCalled();
        expect(targetSubscriber).not.toHaveBeenCalled();
        expect(targetAction).not.toHaveBeenCalled();
        expect(downstreamComputed).not.toHaveBeenCalled();
        expect(reactionError).not.toHaveBeenCalled();
        model.dispose();
    });

    test('SKIP_REACTION does not cancel later computations for the same target', async () => {
        const committedAction = jest.fn();
        const model = createModel({
            source: { type: 'string' as const },
            target: {
                type: 'string' as const,
                default: 'initial',
                reaction: {
                    fields: ['source'],
                    computed: ({ source }) => source === 'skip' ? SKIP_REACTION : source.toUpperCase(),
                    action: [committedAction],
                },
            },
        });

        await model.setField('source', 'skip');
        await model.settled();
        expect(committedAction).not.toHaveBeenCalled();
        await model.setField('source', 'update');
        await model.settled();

        expect(model.getField('target')).toBe('UPDATE');
        expect(committedAction).toHaveBeenCalledTimes(1);
        model.dispose();
    });

    test('a skipped later computation leaves an earlier committed value intact', async () => {
        const firstAction = jest.fn();
        const model = createModel({
            source: { type: 'number' },
            target: {
                type: 'number',
                default: 0,
                reaction: {
                    fields: ['source'],
                    computed: ({ source }) => source === 1 ? 1 : SKIP_REACTION,
                    action: [firstAction],
                },
            },
        });
        try {
            await model.setField('source', 1);
            await model.settled();
            expect(firstAction).toHaveBeenCalledTimes(1);
            firstAction.mockClear();
            await model.setField('source', 2);
            await model.settled();
            expect(model.getField('target')).toBe(1);
            expect(firstAction).not.toHaveBeenCalled();
        } finally {
            model.dispose();
        }
    });

    test('rejects an async computed value without committing it', async () => {
        const action = jest.fn();
        const errorMessage =
            'reaction.computed must return synchronously; move async work to reaction.action';
        // @ts-expect-error exercise the runtime guard for async computed values
        const model = createModel({
            source: { type: 'number' as const },
            target: {
                type: 'number' as const,
                default: 0,
                reaction: {
                    fields: ['source'],
                    computed: async (deps) => deps.source * 2,
                    action: [action],
                },
            },
        });
        const errors: string[] = [];
        model.on('reaction:error', (error) => errors.push(error.message));

        await model.setField('source', 5);
        await model.settled();

        expect(model.getField('target')).toBe(0);
        expect(action).not.toHaveBeenCalled();
        expect(errors).toEqual([errorMessage]);
        expect(model.validationErrors.target?.[0]).toEqual(
            expect.objectContaining({
                rule: 'reaction_error',
                message: errorMessage,
            })
        );
        model.dispose();
    });

    test('settled() resolves only after async reaction.action microtasks finish', async () => {
        let releaseAction!: () => void;
        let actionFinished = false;
        interface S {
            a: number;
            b: number;
        }
        const schema: Model<S> = {
            a: { type: 'number' },
            b: {
                type: 'number',
                default: 0,
                reaction: {
                    fields: ['a'],
                    computed: (deps) => deps.a * 2,
                    action: [async () => {
                        await new Promise<void>((resolve) => {
                            releaseAction = resolve;
                        });
                        actionFinished = true;
                    }],
                },
            },
        };
        const model = createModel<S>(schema);
        await model.setField('a', 5);

        let settled = false;
        const settledPromise = model.settled().then(() => {
            settled = true;
        });
        await Promise.resolve();
        await Promise.resolve();

        expect(settled).toBe(false);
        expect(actionFinished).toBe(false);

        releaseAction();
        await settledPromise;
        expect(actionFinished).toBe(true);
        model.dispose();
    });

    test('reports an async action rejection before settled resolves', async () => {
        interface S {
            source: number;
            target: number;
        }
        const model = createModel<S>({
            source: { type: 'number' },
            target: {
                type: 'number',
                default: 0,
                reaction: {
                    fields: ['source'],
                    computed: (deps) => deps.source * 2,
                    action: [async () => {
                        await Promise.resolve();
                        throw new Error('async action failed');
                    }],
                },
            },
        });
        const errors: string[] = [];
        model.on('reaction:error', (error) => errors.push(error.message));

        await model.setField('source', 4);
        await model.settled();

        expect(model.getField('target')).toBe(8);
        expect(errors).toEqual(['async action failed']);
        expect(model.validationErrors.target?.[0]).toEqual(
            expect.objectContaining({
                rule: 'reaction_error',
                message: 'async action failed',
            })
        );
        model.dispose();
    });

    test('settled() waits for debounced reactions to flush', async () => {
        interface Schema {
            source: string;
            target: string;
        }
        const schema: Model<Schema> = {
            source: { type: 'string', default: '' },
            target: {
                type: 'string',
                default: '',
                reaction: {
                    fields: ['source'],
                    computed: (deps) => deps.source.toUpperCase(),
                },
            },
        };

        const model = createModel<Schema>(schema, {
            debounceReactions: 50,
        });

        await model.setField('source', 'hello');
        // Debounced — should not have fired yet.
        expect(model.getField('target')).toBe('');

        await model.settled();

        expect(model.getField('target')).toBe('HELLO');
        model.dispose();
    });

    test('settled() stays pending when a debounced reaction is rescheduled', async () => {
        const model = createModel({
            source: { type: 'string', default: '' },
            target: {
                type: 'string',
                default: '',
                reaction: {
                    fields: ['source'],
                    computed: (deps) => deps.source.toUpperCase(),
                },
            },
        }, { debounceReactions: 30 });

        await model.setField('source', 'first');
        let settled = false;
        const settledPromise = model.settled().then(() => {
            settled = true;
        });

        await model.setField('source', 'second');
        await new Promise((resolve) => setTimeout(resolve, 10));
        expect(settled).toBe(false);

        await settledPromise;
        expect(model.getField('target')).toBe('SECOND');
        model.dispose();
    });
});

describe('ReactionSystem - lifecycle and rejected actions', () => {
    test.each([false, true])(
        'does not resume debounced work or record a late error after dispose (reject: %s)',
        async (rejectAction) => {
            let releaseAction!: () => void;
            let signalStarted!: () => void;
            const gate = new Promise<void>((resolve) => {
                releaseAction = resolve;
            });
            const started = new Promise<void>((resolve) => {
                signalStarted = resolve;
            });
            const laterComputed = jest.fn(() => 2);
            const laterAction = jest.fn();
            const model = createModel({
                source: { type: 'number' },
                target: {
                    type: 'number',
                    default: 0,
                    reaction: {
                        fields: ['source'],
                        computed: () => 1,
                        action: [async () => {
                            signalStarted();
                            await gate;
                            if (rejectAction) throw new Error('late failure');
                        }],
                    },
                },
                downstream: {
                    type: 'number',
                    default: 0,
                    reaction: {
                        fields: ['target'],
                        computed: laterComputed,
                        action: [laterAction],
                    },
                },
            }, { debounceReactions: 5 });
            await model.setField('source', 1);
            await started;
            model.dispose();
            releaseAction();
            // The owner releases settled waiters on dispose. A new event-loop
            // turn drains these already-resolved action continuations.
            await new Promise((resolve) => setTimeout(resolve, 0));

            expect(laterComputed).toHaveBeenCalledTimes(1);
            expect(laterAction).toHaveBeenCalledTimes(1);
            expect(model.data).toEqual({});
            expect(model.validationErrors).toEqual({});
            expect(model.getDirtyData()).toEqual({});
        }
    );

    test('skips action when a target change listener disposes the model', async () => {
        const action = jest.fn();
        const model = createModel({
            source: { type: 'number' },
            target: {
                type: 'number',
                default: 0,
                reaction: { fields: ['source'], computed: () => 1, action: [action] },
            },
        });
        model.subscribe((data) => data.target, () => model.dispose());
        await model.setField('source', 1);
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(action).not.toHaveBeenCalled();
        expect(model.data).toEqual({});
    });

    test('does not recreate state when a target transform disposes the model', async () => {
        const action = jest.fn();
        const schema: Model<{ source: number; target: number }> = {
            source: { type: 'number' },
            target: {
                type: 'number',
                default: 0,
                transform: (value) => {
                    model.dispose();
                    return value;
                },
                reaction: { fields: ['source'], computed: () => 1, action: [action] },
            },
        };
        const model = createModel<{ source: number; target: number }>(schema);
        await model.setField('source', 1);
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(action).not.toHaveBeenCalled();
        expect(model.data).toEqual({});
        expect(model.validationErrors).toEqual({});
    });

    test.each(['computed', 'action'] as const)(
        'reports %s failures and recovers on the next update',
        async (stage) => {
            const unreadableError = Object.defineProperty(new Error(), 'message', {
                get() { throw new Error('message is unavailable'); },
            });
            const revoked = Proxy.revocable({}, {});
            revoked.revoke();
            const cases = [
                [null, 'null'],
                [undefined, 'undefined'],
                ['offline', 'offline'],
                [new Error('failed'), 'failed'],
                [Object.create(null), 'Error details unavailable'],
                [unreadableError, 'Error details unavailable'],
                [revoked.proxy, 'Error details unavailable'],
            ] as const;
            for (const [reason, message] of cases) {
                const laterAction = jest.fn();
                const model = createModel({
                    source: { type: 'number' },
                    target: {
                        type: 'number',
                        default: 0,
                        reaction: {
                            fields: ['source'],
                            computed: ({ source }) => {
                                if (source === 1 && stage === 'computed') throw reason;
                                return source;
                            },
                            action: [() => {
                                if (model.data.target === 1) return Promise.reject(reason);
                                laterAction();
                            }],
                        },
                    },
                });
                const snapshots: unknown[] = [];
                const onError = jest.fn(() => {
                    snapshots.push(model.validationErrors.target);
                });
                model.on('reaction:error', onError);
                try {
                    await model.setField('source', 1);
                    await model.settled();
                    expect(onError).toHaveBeenCalledTimes(1);
                    expect(onError).toHaveBeenCalledWith(expect.objectContaining({
                        code: 'reaction_error',
                        field: 'target',
                        message,
                        originalError: expect.any(Error),
                    }));
                    expect(snapshots).toEqual([[
                        { field: 'target', rule: 'reaction_error', message },
                    ]]);
                    expect(await model.validateAll()).toBe(false);
                    await model.setField('source', 2);
                    await model.settled();
                    expect(model.getField('target')).toBe(2);
                    expect(laterAction).toHaveBeenCalledTimes(1);
                    expect(model.validationErrors.target).toEqual([]);
                    expect(await model.validateAll()).toBe(true);
                } finally {
                    model.dispose();
                }
            }
        }
    );
});

describe('ReactionSystem - field scheduling boundaries', () => {
    type Callbacks = ConstructorParameters<typeof ReactionSystem>[2];
    const cleanups: Array<() => void> = [];

    function setup(
        schema: Model,
        options: ModelOptions = {},
        overrides: Partial<Callbacks> = {}
    ) {
        const tasks = new PendingTasks();
        const setValue = jest.fn<
            ReturnType<Callbacks['setValue']>,
            Parameters<Callbacks['setValue']>
        >().mockResolvedValue(true);
        const setError = jest.fn();
        const reportError = jest.fn();
        const system = new ReactionSystem(schema, options, {
            getValue: () => 1,
            setValue,
            setError,
            reportError,
            ...overrides,
        }, tasks);
        cleanups.push(() => {
            system.dispose();
            tasks.dispose();
        });
        return { system, tasks, setValue, setError, reportError };
    }

    afterEach(() => {
        cleanups.splice(0).forEach((dispose) => dispose());
        jest.useRealTimers();
    });

    test.each([
        {
            changedFields: ['b', 'a', 'b'],
            expected: [['combined', 'b'], ['onlyB', 'b'], ['onlyA', 'a']],
        },
        {
            changedFields: ['a', 'b', 'a'],
            expected: [['combined', 'a'], ['onlyA', 'a'], ['onlyB', 'b']],
        },
    ])('keeps owner order and first source for $changedFields', async ({ changedFields, expected }) => {
        const { system, tasks, setValue } = setup({
            a: { type: 'number' },
            b: { type: 'number' },
            combined: {
                type: 'number',
                reaction: { fields: ['a', 'b'], computed: (values) => values.a + values.b },
            },
            onlyA: {
                type: 'number',
                reaction: { fields: ['a'], computed: (values) => values.a },
            },
            onlyB: {
                type: 'number',
                reaction: { fields: ['b'], computed: (values) => values.b },
            },
        });
        system.triggerReactionsForFields(changedFields, ['root']);
        await tasks.settled();
        expect(setValue.mock.calls.map(([field, , options]) => [field, options.reactionStack]))
            .toEqual(expected.map(([field, source]) => [field, ['root', source]]));
    });

    test('reads repeated dependencies in declaration order while computing only once', async () => {
        const getValue = jest.fn((field: string) => field === 'a' ? 2 : 3);
        const computed = jest.fn((values: Record<string, any>) => values.a + values.b);
        const { system, tasks, setValue } = setup({
            a: { type: 'number' },
            b: { type: 'number' },
            target: {
                type: 'number',
                reaction: { fields: ['a', 'b', 'a'], computed },
            },
        }, {}, { getValue });
        system.triggerReactionsForFields(['a', 'b', 'a']);
        await tasks.settled();
        expect(getValue.mock.calls).toEqual([['a'], ['b'], ['a']]);
        expect(computed).toHaveBeenCalledTimes(1);
        expect(computed).toHaveBeenCalledWith({ a: 2, b: 3 });
        expect(setValue).toHaveBeenCalledTimes(1);
        expect(setValue).toHaveBeenCalledWith('target', 5, {
            reactionStack: ['a'],
            initializeReactions: false,
        });
    });

    test('reports each missing declaration and still supplies undefined to computed', async () => {
        const getValue = jest.fn(() => 2);
        const computed = jest.fn((values: Record<string, any>) => values.a);
        const { system, tasks, setValue, setError, reportError } = setup({
            a: { type: 'number' },
            target: {
                type: 'number',
                reaction: { fields: ['missing', 'a', 'missing'], computed },
            },
        }, {}, { getValue });
        system.triggerReactionsForFields(['a']);
        await tasks.settled();
        expect(getValue).toHaveBeenCalledTimes(1);
        expect(reportError.mock.calls).toEqual([
            ['dependency:error', {
                code: 'dependency_error',
                field: 'target',
                message: 'Dependency field missing is not defined',
            }],
            ['dependency:error', {
                code: 'dependency_error',
                field: 'target',
                message: 'Dependency field missing is not defined',
            }],
        ]);
        expect(computed.mock.calls[0]![0]).toStrictEqual({ missing: undefined, a: 2 });
        expect(setValue).toHaveBeenCalledWith('target', 2, expect.any(Object));
        expect(setError).not.toHaveBeenCalled();
    });

    test('keeps the reaction definition as the computed call receiver', async () => {
        const computed = jest.fn((values: Record<string, any>) => values.a);
        const reaction: Reaction = {
            fields: ['a'],
            computed,
        };
        const { system, tasks } = setup({
            a: { type: 'number' },
            target: { type: 'number', reaction },
        });
        system.triggerReactionsForFields(['a']);
        await tasks.settled();
        expect(computed.mock.contexts).toEqual([reaction]);
    });

    test('preserves a timer registered synchronously by computed and its replacement path', async () => {
        jest.useFakeTimers();
        let runs = 0;
        const computed = jest.fn(() => {
            runs++;
            if (runs === 1) system.triggerReactionsForFields(['b'], ['nested']);
            return runs;
        });
        const fixture = setup({
            a: { type: 'number' },
            b: { type: 'number' },
            target: { type: 'number', reaction: { fields: ['a', 'b'], computed } },
        }, { debounceReactions: 5 });
        const system = fixture.system;
        system.triggerReactionsForFields(['a'], ['outer']);
        let idle = false;
        const settled = fixture.tasks.settled().then(() => { idle = true; });

        await jest.advanceTimersByTimeAsync(5);
        expect(computed).toHaveBeenCalledTimes(1);
        expect(jest.getTimerCount()).toBe(1);
        expect(idle).toBe(false);
        system.triggerReactionsForFields(['b'], ['replacement']);
        expect(jest.getTimerCount()).toBe(1);

        await jest.advanceTimersByTimeAsync(5);
        await settled;
        expect(computed).toHaveBeenCalledTimes(2);
        expect(idle).toBe(true);
        expect(fixture.setValue.mock.calls.map(([field, value, options]) =>
            [field, value, options.reactionStack]
        )).toEqual([
            ['target', 1, ['outer', 'a']],
            ['target', 2, ['replacement', 'b']],
        ]);
    });

    test.each(['read', 'computed'])('stops writeback when %s disposes the system', async (stage) => {
        const action = jest.fn();
        const getValue = jest.fn(() => {
            if (stage === 'read') system.dispose();
            return 1;
        });
        const computed = jest.fn(() => {
            if (stage === 'computed') system.dispose();
            return 2;
        });
        const fixture = setup({
            a: { type: 'number' },
            b: { type: 'number' },
            target: {
                type: 'number',
                reaction: { fields: ['a', 'b'], computed, action: [action] },
            },
        }, {}, { getValue });
        const system = fixture.system;
        system.triggerReactionsForFields(['a']);
        await fixture.tasks.settled();
        system.triggerReactionsForFields(['b']);
        expect(getValue).toHaveBeenCalledTimes(stage === 'read' ? 1 : 2);
        expect(computed).toHaveBeenCalledTimes(stage === 'read' ? 0 : 1);
        expect(fixture.setValue).not.toHaveBeenCalled();
        expect(action).not.toHaveBeenCalled();
        expect(fixture.reportError).not.toHaveBeenCalled();
    });

    test('stops the pass when a cycle error listener disposes the system', async () => {
        const computed = jest.fn(() => 1);
        const reportError = jest.fn(() => { system.dispose(); });
        const fixture = setup({
            a: { type: 'number' },
            first: { type: 'number', reaction: { fields: ['a'], computed } },
            second: { type: 'number', reaction: { fields: ['a'], computed } },
        }, {}, { reportError });
        const system = fixture.system;
        system.triggerReactionsForFields(['a'], ['first']);
        await fixture.tasks.settled();
        expect(reportError).toHaveBeenCalledTimes(1);
        expect(reportError).toHaveBeenCalledWith('reaction:error', {
            code: 'circular_dependency',
            field: 'first',
            message: 'Circular dependency detected: first -> first',
        });
        expect(computed).not.toHaveBeenCalled();
        expect(fixture.setValue).not.toHaveBeenCalled();
        expect(fixture.setError).not.toHaveBeenCalled();
    });
});

describe('ReactionSystem - direct unit tests', () => {
    test('reaction error when dependency access throws', () => {
        const errorSpy = jest
            .spyOn(console, 'error')
            .mockImplementation(() => {});

        const callOrder: string[] = [];
        const setError = jest.fn(() => callOrder.push('setError'));
        const reportError = jest.fn(() => callOrder.push('reportError'));
        const system = new ReactionSystem(
            {
                a: { type: 'string', default: '' },
                b: {
                    type: 'string',
                    default: '',
                    reaction: {
                        fields: ['a'],
                        computed: (values) => values.a,
                    },
                },
            },
            { debounceReactions: 0 },
            {
                getValue: () => {
                    throw new Error('getValue failed');
                },
                setValue: async () => true,
                setError,
                reportError,
            },
            new PendingTasks()
        );

        system.triggerReactionsForFields(['a']);

        expect(setError).toHaveBeenCalledWith(
            'b',
            expect.objectContaining({ rule: 'reaction_error' })
        );
        expect(reportError).toHaveBeenCalledWith(
            'reaction:error',
            expect.objectContaining({
                code: 'reaction_error',
                field: 'b',
                message: 'getValue failed',
            })
        );
        expect(callOrder).toEqual(['setError', 'reportError']);

        errorSpy.mockRestore();
    });

    test('clears pending reaction timeouts on dispose', () => {
        jest.useFakeTimers();
        const clearSpy = jest.spyOn(globalThis, 'clearTimeout');

        const system = new ReactionSystem(
            {
                input: { type: 'string', default: '' },
                output: {
                    type: 'string',
                    default: '',
                    reaction: {
                        fields: ['input'],
                        computed: (values) => values.input.toUpperCase(),
                    },
                },
            },
            { debounceReactions: 100 },
            {
                getValue: () => 'x',
                setValue: async () => true,
                setError: () => {},
                reportError: () => {},
            },
            new PendingTasks()
        );

        system.triggerReactionsForFields(['input']);
        system.dispose();

        expect(clearSpy).toHaveBeenCalled();

        jest.useRealTimers();
    });

    test('clears previous timeout when re-scheduling debounced reactions', () => {
        jest.useFakeTimers();
        const clearSpy = jest.spyOn(globalThis, 'clearTimeout');

        const system = new ReactionSystem(
            {
                input: { type: 'string', default: '' },
                output: {
                    type: 'string',
                    default: '',
                    reaction: {
                        fields: ['input'],
                        computed: (values) => values.input.toUpperCase(),
                    },
                },
            },
            { debounceReactions: 50 },
            {
                getValue: () => 'x',
                setValue: async () => true,
                setError: () => {},
                reportError: () => {},
            },
            new PendingTasks()
        );

        system.triggerReactionsForFields(['input']);
        system.triggerReactionsForFields(['input']);

        expect(clearSpy).toHaveBeenCalled();

        jest.useRealTimers();
    });

    test('scheduleReaction / processReaction work with default reactionStack', async () => {
        const reaction = {
            fields: ['input'],
            computed: (values: Record<string, any>) => values.input,
        };

        const tasks = new PendingTasks();
        const setValue = jest.fn().mockResolvedValue(true);
        const system = new ReactionSystem(
            {
                input: { type: 'string', default: '' },
                output: { type: 'string', default: '', reaction },
            },
            { debounceReactions: 0 },
            {
                getValue: () => 'x',
                setValue,
                setError: () => {},
                reportError: () => {},
            },
            tasks
        );

        const anySystem = system as any;
        anySystem.scheduleReaction('output', 0);
        await anySystem.processReaction('output');
        await tasks.settled();
        expect(setValue).toHaveBeenCalledTimes(2);
        expect(setValue).toHaveBeenCalledWith('output', 'x', {
            reactionStack: [],
            initializeReactions: false,
        });
        system.dispose();
        tasks.dispose();
    });

    test('dispose on ModelManager clears scheduled reactions', async () => {
        const spy = jest.fn();
        interface Schema {
            source: string;
            target: string;
        }
        const schema: Model<Schema> = {
            source: { type: 'string', default: 'a' },
            target: {
                type: 'string',
                default: 'b',
                reaction: {
                    fields: ['source'],
                    computed: (values) => {
                        spy();
                        return values.source;
                    },
                },
            },
        };

        const manager = new ModelManager<Schema>(schema, {
            debounceReactions: 100,
        });

        manager.setField('source', 'changed');
        manager.dispose();

        await new Promise((r) => setTimeout(r, 150));
        expect(spy).not.toHaveBeenCalled();
    });
});
