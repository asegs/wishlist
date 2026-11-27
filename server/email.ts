import { Resend } from 'resend';
import { config } from './config.ts';

export interface Email { to: string; subject: string; html: string; text: string }

const resend = config.email.resendApiKey ? new Resend(config.email.resendApiKey) : null;

/** Sends an email via Resend, or logs it when RESEND_API_KEY isn't set. Never throws. */
export async function sendEmail(email: Email): Promise<void> {
  if (!resend) {
    console.log(`[email] to=${email.to} subject="${email.subject}"\n${email.text}`);
    return;
  }
  try {
    const { error } = await resend.emails.send({ from: config.email.from, ...email });
    if (error) console.error('[email] send failed:', error);
  } catch (err) {
    console.error('[email] send failed:', err);
  }
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ESCAPES[c]);
