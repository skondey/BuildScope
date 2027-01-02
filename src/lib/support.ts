// The public support address. It is shown only when the operator has configured one (VITE_SUPPORT_EMAIL).
// There is no contact form: a form would need a real delivery service, and a fake "message sent" is worse than none.
import { EMAIL_PATTERN } from './authErrors';
export function readSupportEmail(value: string | undefined): string | null {
  const email = value?.trim() ?? '';
  return email && email.length <= 254 && EMAIL_PATTERN.test(email) ? email : null;
}
export const supportEmail = readSupportEmail(import.meta.env.VITE_SUPPORT_EMAIL as string | undefined);
