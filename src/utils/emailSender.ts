// ABOUTME: Sends emails via Gmail SMTP with resume attachment using nodemailer.
// ABOUTME: Credentials loaded from .env file (GMAIL_USER and GMAIL_APP_PASSWORD).

import nodemailer from 'nodemailer';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { logger } from './logger.js';
import { getProjectRoot } from './fileHelpers.js';

interface EmailOptions {
  to: string;
  subject: string;
  body: string;
  resumePath: string;
}

interface EmailCredentials {
  user: string;
  appPassword: string;
}

function loadEnv(): Record<string, string> {
  const envPath = path.join(getProjectRoot(), '.env');
  if (!existsSync(envPath)) return {};

  const content = readFileSync(envPath, 'utf-8');
  const vars: Record<string, string> = {};
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    vars[key] = val;
  }
  return vars;
}

export function loadEmailCredentials(): EmailCredentials | null {
  const env = loadEnv();
  const user = env['GMAIL_USER'] || process.env['GMAIL_USER'];
  const appPassword = env['GMAIL_APP_PASSWORD'] || process.env['GMAIL_APP_PASSWORD'];

  if (!user || !appPassword) return null;
  return { user, appPassword };
}

export async function sendEmail(options: EmailOptions): Promise<boolean> {
  const creds = loadEmailCredentials();
  if (!creds) {
    logger.error('Gmail credentials not found. Create a .env file with GMAIL_USER and GMAIL_APP_PASSWORD.');
    logger.info('  Steps:');
    logger.info('  1. Go to myaccount.google.com/apppasswords');
    logger.info('  2. Generate an app password for "Mail"');
    logger.info('  3. Create .env file in project root with:');
    logger.info('     GMAIL_USER=gajananbankar1999@gmail.com');
    logger.info('     GMAIL_APP_PASSWORD=your-16-char-app-password');
    return false;
  }

  if (!existsSync(options.resumePath)) {
    logger.error(`Resume not found: ${options.resumePath}`);
    return false;
  }

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: creds.user,
      pass: creds.appPassword,
    },
  });

  const resumeFilename = path.basename(options.resumePath);

  const mailOptions = {
    from: `Gajanan Bankar <${creds.user}>`,
    to: options.to,
    subject: options.subject,
    text: options.body,
    attachments: [
      {
        filename: resumeFilename,
        path: options.resumePath,
      },
    ],
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    logger.success(`Email sent to ${options.to} (Message ID: ${info.messageId})`);
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error(`Failed to send email to ${options.to}: ${msg}`);
    if (msg.includes('Invalid login') || msg.includes('auth')) {
      logger.info('  Check your GMAIL_APP_PASSWORD in .env — it may be incorrect or revoked.');
    }
    return false;
  }
}
