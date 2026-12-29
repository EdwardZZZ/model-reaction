/** @jest-environment jsdom */
import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createModel } from 'model-reaction';
import { EmailSettingsExample, EmailSettingsForm } from '../react-best-practices/7-6-submission-flow';

it('rejects a pending invalid draft, then saves the corrected email once across two clicks', async () => {
    let finishSave!: () => void;
    const save = jest.fn(() => new Promise<void>((resolve) => { finishSave = resolve; }));
    render(<StrictMode><EmailSettingsExample save={save} /></StrictMode>);
    const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Email address' });
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Save email' });

    fireEvent.change(input, { target: { value: 'taken@example.com' } });
    expect(input.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(button);
    expect(input.disabled).toBe(true);
    await screen.findByText('That email is already in use.');
    await waitFor(() => expect(button.disabled).toBe(false));
    expect(input.value).toBe('taken@example.com');
    expect(save).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: 'new@example.com' } });
    act(() => {
        button.click();
        button.click();
    });
    expect(input.disabled).toBe(true);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1), { timeout: 3000 });
    expect(save.mock.calls[0]).toEqual([{ email: 'new@example.com' }]);
    expect(button.disabled).toBe(true);
    await act(async () => finishSave());
    expect(screen.getByText('Save #1 completed for new@example.com')).toBeTruthy();
    expect(input.disabled).toBe(false);
});

it('shows a write exception, then unlocks for a retry after a save failure', async () => {
    const model = createModel({
        email: {
            type: 'string',
            default: 'reader@example.com',
            transform(value: string) {
                if (value.includes(' ')) throw new Error('Remove the space in the email address.');
                return value;
            },
        },
    });
    const save = jest.fn<Promise<void>, [Readonly<{ email: string }>]>()
        .mockRejectedValueOnce(new Error('Connection lost. Try again.'))
        .mockResolvedValue(undefined);
    const view = render(<EmailSettingsForm model={model} save={save} />);
    try {
        const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Email address' });
        const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Save email' });
        fireEvent.change(input, { target: { value: 'bad address@example.com' } });
        fireEvent.click(button);
        await screen.findByText('Remove the space in the email address.');
        await waitFor(() => expect(button.disabled).toBe(false));
        expect(input.value).toBe('bad address@example.com');
        expect(model.data.email).toBe('reader@example.com');
        expect(save).not.toHaveBeenCalled();

        fireEvent.change(input, { target: { value: 'retry@example.com' } });
        fireEvent.click(button);
        await screen.findByText('Connection lost. Try again.');
        expect(button.disabled).toBe(false);
        fireEvent.click(button);
        await screen.findByText('Save #1 completed for retry@example.com');
        expect(save.mock.calls).toEqual([[{ email: 'retry@example.com' }], [{ email: 'retry@example.com' }]]);
        expect(screen.queryByRole('alert')).toBeNull();
    } finally {
        view.unmount();
        model.dispose();
    }
});
