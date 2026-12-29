/** Reading a thrown value's prototype or message, or converting it to text, can itself throw. */
export function describeError(reason: unknown) {
    let originalError: Error | undefined;
    let message: string;
    try {
        if (reason instanceof Error) originalError = reason;
        message = String(originalError ? originalError.message : reason);
    } catch {
        message = 'Error details unavailable';
    }
    return { message, originalError };
}
