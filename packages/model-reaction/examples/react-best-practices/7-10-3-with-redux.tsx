/**
 * docs/COMPARISON.md#combining-a-store-and-a-model — Combine with Redux Toolkit
 *
 * In Redux apps, keep RTK as the application skeleton and drop a
 * `model-reaction` model wherever you would otherwise spawn a slice
 * purely for an editor / wizard / form.
 *
 * NOTE: this demo imports `react-redux`. If it is not installed in your
 * project, run `npm install react-redux` before using it.
 *
 * `userSchema`, `selectCurrentUserId` and `saveUser` are project-specific
 * placeholders — replace them with your real implementations.
 */
import * as React from 'react';
import { useEffect, useState } from 'react';
void React;

import { useDispatch, useSelector } from 'react-redux';

import { createModel, type ModelReturn } from 'model-reaction';
import { ModelProvider } from 'model-reaction/react';

interface User {
    id: string;
    name: string;
}

// Project-provided slice glue (placeholders).
declare const userSchema: Parameters<typeof createModel<User>>[0];
declare function selectCurrentUserId(state: unknown): string;
declare function saveUser(data: User): { type: string; payload: User };

function UserForm({ onSubmit }: { onSubmit: () => void }) {
    return <button type="button" onClick={onSubmit}>Save</button>;
}

export function EditUserPage() {
    const userId = useSelector(selectCurrentUserId);
    return <EditUserSession key={userId} userId={userId} />;
}

function EditUserSession({ userId }: { userId: string }) {
    const dispatch = useDispatch();
    const [model, setModel] = useState<ModelReturn<User> | null>(null);
    useEffect(() => {
        const owned = createModel<User>(userSchema);
        setModel(owned);
        return () => owned.dispose();
    }, [userId]);

    if (!model) return null;

    async function onSave() {
        try {
            await model.settled();
            const ok = await model.validateAll();
            if (!ok) return;
            dispatch(saveUser(model.data));
        } catch (error) {
            console.error(error);
        }
    }

    return (
        <ModelProvider model={model}>
            <UserForm onSubmit={onSave} />
        </ModelProvider>
    );
}
