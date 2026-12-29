/**
 * docs/COMPARISON.md#combining-a-store-and-a-model
 * Copy 7-6-submission-flow.tsx alongside this file. The host app supplies
 * the selector, the API request, and the Redux action creator below.
 */
import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { createModel, type ModelReturn } from 'model-reaction';
import { ValidationRules } from 'model-reaction/validation';
import { EmailSettingsForm } from './7-6-submission-flow';

interface User {
    id: string;
    email: string;
}

type EmailSettings = Pick<User, 'email'>;

declare function selectCurrentUser(state: unknown): User | null;
declare function saveUser(user: User): Promise<User>;
declare function userSaved(user: User): { type: string; payload: User };

export function EditUserPage() {
    const user = useSelector(selectCurrentUser);
    return user && <EditUserSession key={user.id} user={user} />;
}

function EditUserSession({ user }: { user: User }) {
    const dispatch = useDispatch();
    // Only switching records starts a new edit session.
    const [initialEmail] = useState(user.email);
    const [model, setModel] = useState<ModelReturn<EmailSettings> | null>(null);
    useEffect(() => {
        const owned = createModel<EmailSettings>({
            email: {
                type: 'string',
                default: initialEmail,
                validator: [ValidationRules.required, ValidationRules.email],
            },
        });
        setModel(owned);
        return () => owned.dispose();
    }, [initialEmail]);

    async function save({ email }: Readonly<EmailSettings>) {
        const accepted = await saveUser({ id: user.id, email });
        dispatch(userSaved(accepted));
    }

    return model && <EmailSettingsForm model={model} save={save} />;
}
