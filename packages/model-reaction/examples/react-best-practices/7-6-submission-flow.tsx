/**
 * docs/REACT.md#submission-flow — Submission flow
 *
 * Only the model-validation portion of submission is shown here.
 * The application owns duplicate-submission guards, input readiness/locking,
 * submitting state, and exceptional failure handling; see docs/REACT.md.
 */
import * as React from 'react';
void React;

import { createModel } from 'model-reaction';
import { ValidationRules } from 'model-reaction/validation';
import { useModel } from 'model-reaction/react';

interface User {
    name: string;
    email: string;
}

const userModel = createModel<User>({
    name:  { type: 'string', default: '', validator: [ValidationRules.required] },
    email: {
        type: 'string',
        default: '',
        validator: [ValidationRules.required, ValidationRules.email],
    },
});

const api = {
    save: async (_data: User): Promise<void> => {
        // pretend network call
    },
};

export function SubmitButton() {
    const model = useModel<User>();
    async function onSubmit() {
        await model.settled();
        const ok = await model.validateAll();
        if (!ok) return;
        await api.save(model.data);
    }
    return <button type="button" onClick={onSubmit}>Submit</button>;
}

export { userModel };
