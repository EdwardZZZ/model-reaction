import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createModel, type ModelReturn } from 'model-reaction';
import { useDraftField } from 'model-reaction/react';
import { Rule, ValidationRules } from 'model-reaction/validation';

interface EmailSettings {
    email: string;
}

type SaveSettings = (settings: Readonly<EmailSettings>) => Promise<void>;

function delay(ms: number) {
    return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

async function isEmailAvailable(email: string) {
    await delay(300);
    return email.toLowerCase() !== 'taken@example.com';
}

// Simulate the save request locally. Pass your API function as the save prop.
const demoSave: SaveSettings = () => delay(400);

export function EmailSettingsExample({ create = createModel, save = demoSave }: {
    create?: typeof createModel;
    save?: SaveSettings;
}) {
    const [model, setModel] = useState<ModelReturn<EmailSettings> | null>(null);
    useEffect(() => {
        const owned = create<EmailSettings>({
            email: {
                type: 'string',
                default: 'reader@example.com',
                validator: [
                    ValidationRules.required.withMessage('Enter an email address.'),
                    ValidationRules.email.withMessage('Enter a valid email address.'),
                    new Rule('available', 'That email is already in use.', isEmailAvailable),
                ],
            },
        });
        setModel(owned);
        return () => owned.dispose();
    }, [create]);

    if (!model) return null;
    return (
        <section className="scenario">
            <h2>Notification email</h2>
            <p className="scenario-desc">
                Try <code>taken@example.com</code> to see an availability error.
                {save === demoSave && ' Choose another address to try a simulated save.'}
            </p>
            <EmailSettingsForm model={model} save={save} />
        </section>
    );
}

export function EmailSettingsForm({ model, save }: {
    model: ModelReturn<EmailSettings>;
    save: SaveSettings;
}) {
    const email = useDraftField(model, 'email');
    const errorId = useId();
    const inFlight = useRef(false);
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState('');
    const [lastSave, setLastSave] = useState({ count: 0, email: '' });

    async function onSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (inFlight.current) return;
        email.onBlur(); // Reveal field errors on keyboard submission, too.
        setSubmitError('');
        if (email.writeError) return;

        inFlight.current = true;
        try {
            const submittedEmail = new FormData(event.currentTarget).get('email');
            setSubmitting(true);
            await model.settled();
            const valid = await model.validateAll();
            if (!valid) return;

            // A write exception can leave a valid older value in the model.
            // This schema stores the exact text displayed in the input.
            const payload = model.data;
            if (payload.email !== submittedEmail) {
                setSubmitError('Edit the email address and try again.');
                return;
            }
            await save(payload);
            setLastSave((previous) => ({ count: previous.count + 1, email: payload.email }));
        } catch (error) {
            setSubmitError(error instanceof Error ? error.message : 'Could not save the email address.');
        } finally {
            inFlight.current = false;
            setSubmitting(false);
        }
    }

    return (
        <form noValidate onSubmit={onSubmit}>
            <label className="field">
                <span className="field-label">Email address</span>
                <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={email.draft}
                    onChange={(event) => email.setDraft(event.target.value)}
                    onBlur={email.onBlur}
                    disabled={submitting}
                    aria-busy={email.meta.validating}
                    aria-invalid={email.showError}
                    aria-describedby={email.showError ? errorId : undefined}
                />
            </label>
            {email.showError && (
                <p id={errorId} className="field-error" role="alert">
                    {email.writeError?.message ?? email.meta.errors[0]?.message}
                </p>
            )}
            <button type="submit" disabled={submitting}>Save email</button>
            {submitError && !email.showError && <p className="field-error" role="alert">{submitError}</p>}
            <p role="status">
                {submitting ? 'Submitting…' : email.meta.validating ? 'Checking availability…' : ''}
            </p>
            {lastSave.count > 0 && <p>Save #{lastSave.count} completed for {lastSave.email}</p>}
        </form>
    );
}
