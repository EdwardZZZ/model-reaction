/**
 * docs/REACT.md#basic-example — Avoid prop drilling with `<ModelProvider>`
 *
 * Wrap the form root once, then descendants pull the model out via
 * `useModel<T>()` without prop-drilling. For saving, see 7-6-submission-flow.tsx.
 */
import { useEffect, useState } from 'react';
import { createModel, type ModelReturn } from 'model-reaction';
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

function NameField() {
    const model = useModel<User>();
    const { draft, setDraft, onBlur, showError, meta, writeError } = useDraftField(model, 'name');
    return (
        <label>
            Name
            <input value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={onBlur} aria-invalid={showError} />
            {showError && <span role="alert">{writeError?.message ?? meta.errors[0]?.message}</span>}
        </label>
    );
}

function AddressFields() {
    const model = useModel<User>();
    const { draft, setDraft } = useDraftField(model, 'address');
    return (
        <label>Address <input value={draft} onChange={(e) => setDraft(e.target.value)} /></label>
    );
}

export function UserForm() {
    const [model, setModel] = useState<ModelReturn<User> | null>(null);
    useEffect(() => {
        const owned = createModel<User>({
            name: { type: 'string', default: '', validator: [ValidationRules.required] },
            address: { type: 'string', default: '' },
        });
        setModel(owned);
        return () => owned.dispose();
    }, []);

    if (!model) return null;
    return (
        <ModelProvider model={model}>
            <NameField />
            <AddressFields />
        </ModelProvider>
    );
}
