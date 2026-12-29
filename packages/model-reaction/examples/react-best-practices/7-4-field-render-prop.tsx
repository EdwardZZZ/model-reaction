/**
 * docs/REACT.md#hooks--components — `<Field>` for committed-value controls
 *
 * Use the `<Field>` render-prop form for controls such as selects that can
 * bind directly to committed data without an edit-in-progress text value.
 */
import * as React from 'react';
void React;

import { createModel } from 'model-reaction';
import { Field, ModelProvider } from 'model-reaction/react';
import { Rule } from 'model-reaction/validation';

const plans = ['free', 'pro'] as const;
interface User {
    plan: typeof plans[number];
}

function isPlan(value: unknown): value is User['plan'] {
    return plans.some((plan) => plan === value);
}

const userModel = createModel<User>({
    plan: {
        type: 'enum', values: plans, default: 'free',
        validator: [new Rule('plan', 'Choose a listed plan.', isPlan)],
    },
});

export function PlanFieldDemo() {
    return (
        <ModelProvider model={userModel}>
            <Field<User, 'plan'> name="plan">
                {({ value, setValue, meta }) => (
                    <label>
                        <select
                            value={value}
                            onChange={(e) => {
                                const plan = e.currentTarget.value;
                                if (isPlan(plan)) void setValue(plan);
                            }}
                            aria-invalid={meta.errors.length > 0}
                        >
                            <option value="free">Free</option>
                            <option value="pro">Pro</option>
                        </select>
                        {meta.errors.length > 0 && <span>{meta.errors[0]?.message}</span>}
                    </label>
                )}
            </Field>
        </ModelProvider>
    );
}
