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
  const senderName = (process.env.BREVO_SENDER_NAME || 'SafePulse Security').trim();

  if (!apiKey) {
    if (process.env.NODE_ENV === 'production') {
      return {
        sent: false,
        error: 'Email verification is not configured on server (missing BREVO_API_KEY).',
      };
    }
    console.warn(`[Mailer DEV] BREVO_API_KEY not set. Verification OTP for ${toEmail}: ${otp}`);
    return { sent: false, devOtp: otp };
  }

  if (!senderEmail) {
    return {
      sent: false,
      error: 'Email sender not configured on server (missing BREVO_SENDER_EMAIL).',
    };
  }

  const safeName = escapeHtml(toName || 'SafePulse Member');
  const htmlContent = `
    <div style="background:#060A07;padding:28px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#ECFDF3;">
      <div style="max-width:460px;margin:0 auto;background:#0D1510;border:1px solid rgba(34,197,94,0.28);border-radius:18px;padding:28px;">
        <div style="font-size:12px;font-weight:800;letter-spacing:1.2px;color:#4ADE80;text-transform:uppercase;margin-bottom:8px;">
          SafePulse Guardian Network
        </div>
        <h2 style="margin:0 0 12px 0;font-size:20px;color:#FFFFFF;">Verify your email address</h2>
        <p style="margin:0 0 18px 0;font-size:14px;line-height:1.5;color:#A7B8AD;">
          Hi ${safeName}, enter this 6-digit verification code in SafePulse to activate your safety profile:
        </p>
        <div style="background:#050906;border:1px solid rgba(34,197,94,0.45);border-radius:14px;padding:18px;text-align:center;margin:18px 0;">
          <span style="font-size:32px;font-weight:800;letter-spacing:8px;color:#4ADE80;font-variant-numeric:tabular-nums;">${otp}</span>
        </div>
        <p style="margin:0 0 8px 0;font-size:12px;color:#A7B8AD;">
          This code expires in <strong>10 minutes</strong>.
        </p>
        <p style="margin:0;font-size:11px;color:#6E8275;">
          If you did not try to create or access a SafePulse account, you can safely ignore this email.
        </p>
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
        textContent: `Hi ${toName || 'Member'}, your SafePulse email verification code is ${otp}. It expires in 10 minutes.`,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('[Mailer Brevo Error]', response.status, errorText);
      return {
        sent: false,
        error: `Brevo email delivery failed (${response.status}). Check BREVO_API_KEY & verified BREVO_SENDER_EMAIL.`,
      };
    }

    return { sent: true };
  } catch (err: any) {
    console.error('[Mailer Exception]', err);
    return {
      sent: false,
      error: 'Unable to reach Brevo email service. Please try again shortly.',
    };
  }
}
