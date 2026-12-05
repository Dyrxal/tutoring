export function maskAccountEmail(email?: string | null) {
    if (!email) return '';

    const at = email.lastIndexOf('@');
    const local = Array.from(at < 0 ? email : email.slice(0, at));
    const concealed = Math.min(5, local.length);
    const domain = at < 0 ? '' : email.slice(at);

    return local.slice(0, local.length - concealed).join('') + '•'.repeat(concealed) + domain;
}
