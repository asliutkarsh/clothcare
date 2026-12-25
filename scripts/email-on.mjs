// Switches signing in from passwords to codes sent by email. Set up a sender in Supabase first: Authentication, Emails, SMTP settings.
// `node scripts/email-on.mjs` prepares the emails and says what's missing. Add `--switch` once a test email has arrived.
import { readFileSync } from 'node:fs';
import { supabase } from './api.mjs';

const path = '/config/auth', json = (body) => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
export const mail = (title, text) => `<div style="background:#F1EDE4;padding:32px 16px;font-family:Helvetica,Arial,sans-serif;color:#151612"><div style="max-width:420px;margin:0 auto;background:#FBF9F4;border-radius:20px;padding:32px"><p style="margin:0 0 20px;font-weight:700">ClothCare</p><h1 style="margin:0 0 8px;font-size:24px">${title}</h1><p style="margin:0 0 22px;line-height:1.5">${text}</p><p style="margin:0 0 22px;padding:18px;border-radius:14px;background:#DDE3FB;text-align:center;font-size:32px;font-weight:700;letter-spacing:8px">{{ .Token }}</p><p style="margin:0;font-size:13px;line-height:1.5;color:#5C5B52">The code works for 15 minutes. If you didn’t ask for it, you can ignore this email: nobody gets in without the code.</p></div></div>`;
export const settings = {
  mailer_otp_length: 6, mailer_otp_exp: 900,
  mailer_subjects_magic_link: '{{ .Token }} is your ClothCare code', mailer_templates_magic_link_content: mail('Sign in to ClothCare', 'Enter this code where you’re signing in.'),
  mailer_subjects_confirmation: '{{ .Token }} is your ClothCare code', mailer_templates_confirmation_content: mail('Welcome to ClothCare', 'Enter this code to make your account.'),
};

if (process.argv[1]?.endsWith('email-on.mjs')) {
  const now = await supabase(path);
  if (!now.smtp_host || !now.smtp_admin_email) { console.error('There is no sender yet. Fill in the SMTP settings in Supabase under Authentication, Emails, then run this again.'); process.exit(1); }
  await supabase(path, { method: 'PATCH', ...json({ ...settings, rate_limit_email_sent: Math.max(now.rate_limit_email_sent ?? 0, 60) }) });
  console.log(`The emails are ready, and go out from ${now.smtp_admin_email}.`);
  if (process.argv.includes('--switch')) {
    // Passwords end last, so nobody is left without a way in.
    await supabase(path, { method: 'PATCH', ...json({ mailer_autoconfirm: false }) });
    await supabase('/database/query', { method: 'POST', ...json({ query: `begin;\n${readFileSync(new URL('../supabase/sign-in-by-code.sql', import.meta.url), 'utf8')}\ncommit;` }) });
    console.log('People now sign in with a code. Everyone with a password signs in once more.');
  } else console.log('Passwords still work. Send yourself a test, then run this with --switch.');
}
