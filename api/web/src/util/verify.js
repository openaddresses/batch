/**
 * Ask the API to email a new verification link.
 *
 * @param {String} user Username or email
 * @returns {Promise<'sent'|'verified'>} 'verified' if the account needs no verification
 */
export async function resendVerification(user) {
    try {
        await window.std('/api/user', {
            method: 'POST',
            body: { username: user }
        });
    } catch (err) {
        if (err.status === 400 && /already verified/i.test(err.message)) return 'verified';
        // Answer the same for unknown accounts as for real ones, like the password reset form
        if (err.status === 404) return 'sent';
        throw err;
    }

    return 'sent';
}
