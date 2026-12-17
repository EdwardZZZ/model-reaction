/**
 * docs/REACT.md#basic-example — Avoid prop drilling with `<ModelProvider>`
 *
 * Wrap the form root once, then descendants pull the model out via
 * `useModel<T>()` without prop-drilling.
 */
import * as React from 'react';
void React;

import { createModel } from 'model-reaction';
import { ValidationRules } from 'model-reaction/validation';
import {
    ModelProvider,
    useModel,
    useDraftField,
} from 'model-reaction/react';

interface User {
    name: string;
    address: string;
}

const userModel = createModel<User>({
    name:    { type: 'string', default: '', validator: [ValidationRules.required] },
    address: { type: 'string', default: '' },
});

function NameField() {
    const model = useModel<User>();
    const { draft, setDraft } = useDraftField(model, 'name');
    return (
        <input value={draft} onChange={(e) => setDraft(e.target.value)} />
    );
}

function AddressFields() {
    const model = useModel<User>();
    const { draft, setDraft } = useDraftField(model, 'address');
    return (
        <input value={draft} onChange={(e) => setDraft(e.target.value)} />
    );
}

function SubmitButton() {
    const model = useModel<User>();
    async function onSubmit() {
        try {
            await model.settled();
            const valid = await model.validateAll();
            console.log(valid ? 'Form is ready to submit' : model.validationErrors);
        } catch (error) {
            console.error(error);
        }
    }
    return <button type="button" onClick={() => void onSubmit()}>Submit</button>;
}

export function UserForm() {
    return (
        <ModelProvider model={userModel}>
            <NameField />
            <AddressFields />
            <SubmitButton />
        </ModelProvider>
    );
}
