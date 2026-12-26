export interface SendOtpResult {
  sent: boolean;
  devOtp?: string;
  error?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const MAIL_DOWN = 'We couldn’t send your code right now. Please try again in a few minutes.';

/** True when the server has what it needs to send email. Shown on /health; never exposes the values. */
export function isEmailConfigured(): boolean {
  return Boolean((process.env.BREVO_API_KEY || '').trim() && (process.env.BREVO_SENDER_EMAIL || '').trim());
}

/**
 * Send a 6-digit SafePulse verification OTP via Brevo's HTTPS transactional API.
 */
export async function sendVerificationOtpEmail(
  toEmail: string,
  toName: string,
  otp: string
): Promise<SendOtpResult> {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  const senderEmail = (process.env.BREVO_SENDER_EMAIL || '').trim();
  const senderName = (process.env.BREVO_SENDER_NAME || 'SafePulse').trim();

  if (!apiKey) {
    if (process.env.NODE_ENV === 'production') {
      console.error('[Mailer] BREVO_API_KEY is not set, so no verification email can be sent.');
      return { sent: false, error: MAIL_DOWN };
    }
    console.warn(`[Mailer DEV] BREVO_API_KEY not set. Verification OTP for ${toEmail}: ${otp}`);
    return { sent: false, devOtp: otp };
  }

  if (!senderEmail) {
    console.error('[Mailer] BREVO_SENDER_EMAIL is not set, so no verification email can be sent.');
    return { sent: false, error: MAIL_DOWN };
  }

  const safeName = escapeHtml(toName || 'SafePulse Member');
  const htmlContent = `
    <div style="background:#ECEEF1;padding:28px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1E2129;">
      <div style="max-width:440px;margin:0 auto;background:#FFFFFF;border:1px solid #D9DCE2;border-radius:16px;overflow:hidden;">
        <div style="height:6px;background:#F5C518;"></div>
        <div style="padding:26px 26px 24px;">
          <div style="font-size:17px;font-weight:700;color:#1E2129;margin-bottom:18px;">SafePulse</div>
          <h1 style="margin:0 0 10px;font-size:21px;line-height:1.3;color:#1E2129;">Your verification code</h1>
          <p style="margin:0 0 18px;font-size:15px;line-height:1.5;color:#4A4F5A;">
            Hi ${safeName}, enter this code in SafePulse to finish setting up your account.
          </p>
          <div style="background:#F6F7F9;border:1px solid #D9DCE2;border-radius:12px;padding:16px;text-align:center;margin:0 0 18px;">
            <span style="font-size:34px;font-weight:800;letter-spacing:8px;color:#1E2129;font-variant-numeric:tabular-nums;">${otp}</span>
          </div>
          <p style="margin:0 0 6px;font-size:13px;color:#4A4F5A;">It expires in 10 minutes.</p>
          <p style="margin:0;font-size:12px;color:#7A808C;">
            Didn’t try to sign up for SafePulse? You can ignore this email.
          </p>
        </div>
      </div>
    </div>
  `.trim();

  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': apiKey,
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: toEmail, name: toName || toEmail }],
        subject: `${otp} is your SafePulse verification code`,
        htmlContent,
        textContent: `Hi ${toName || 'there'}, your SafePulse verification code is ${otp}. It expires in 10 minutes. If you didn't try to sign up, you can ignore this email.`,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('[Mailer Brevo Error]', response.status, errorText);
      return { sent: false, error: MAIL_DOWN };
    }

    return { sent: true };
  } catch (err: any) {
    console.error('[Mailer Exception]', err);
    return { sent: false, error: MAIL_DOWN };
  }
}
