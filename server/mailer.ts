interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export type EmailDeliveryStatus = 'sent' | 'not_configured' | 'failed';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendEmail(input: SendEmailInput): Promise<{ sent: boolean; status: EmailDeliveryStatus }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { sent: false, status: 'not_configured' };
  }

  const from = process.env.EMAIL_FROM?.trim() || 'InkRoute Africa <notifications@inkroute.africa>';

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: input.subject,
        text: input.text,
        html: input.html,
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      console.error('Resend email delivery failed:', res.status, body.slice(0, 300));
      return { sent: false, status: 'failed' };
    }

    return { sent: true, status: 'sent' };
  } catch (err) {
    console.error('Email delivery error:', err);
    return { sent: false, status: 'failed' };
  }
}

export async function sendManuscriptDeletedEmail(params: {
  to: string;
  recipientName: string;
  bookTitle: string;
  authorName: string;
  actor: 'admin' | 'writer';
  reason?: string;
}): Promise<{ sent: boolean; status: EmailDeliveryStatus }> {
  const safeRecipient = escapeHtml(params.recipientName || 'there');
  const safeTitle = escapeHtml(params.bookTitle);
  const safeAuthor = escapeHtml(params.authorName);
  const trimmedReason = params.reason?.trim() || '';
  const safeReason = escapeHtml(trimmedReason);

  const isByAdmin = params.actor === 'admin';
  const subject = isByAdmin
    ? `Your manuscript "${params.bookTitle}" has been deleted`
    : `Manuscript deleted by author: "${params.bookTitle}"`;

  const leadText = isByAdmin
    ? `An administrator has permanently deleted your submitted manuscript "${params.bookTitle}" from InkRoute Africa.`
    : `${params.authorName} has permanently deleted their submitted manuscript "${params.bookTitle}" from InkRoute Africa.`;

  const reasonText = trimmedReason ? `\n\nNote from administrator: ${trimmedReason}` : '';
  const text = `Hello ${params.recipientName || 'there'},\n\n${leadText}${reasonText}\n\n— InkRoute Africa`;

  const leadHtml = isByAdmin
    ? `An administrator has permanently deleted your submitted manuscript <strong>&ldquo;${safeTitle}&rdquo;</strong> from InkRoute Africa.`
    : `<strong>${safeAuthor}</strong> has permanently deleted their submitted manuscript <strong>&ldquo;${safeTitle}&rdquo;</strong> from InkRoute Africa.`;

  const reasonHtml = trimmedReason
    ? `<p style="margin:16px 0 0;padding:12px 14px;background:#F4EFE6;border-left:3px solid #6B4423;color:#3D3229;font-size:14px;line-height:1.5;"><strong>Note from administrator:</strong> ${safeReason}</p>`
    : '';

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#FAF7F2;font-family:Georgia,serif;color:#1F1A17;">
    <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E5DDD0;border-radius:6px;padding:28px;">
      <p style="margin:0 0 8px;font-family:Arial,sans-serif;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#7C7064;">InkRoute Africa</p>
      <h1 style="margin:0 0 16px;font-size:22px;font-weight:normal;color:#1F1A17;">${isByAdmin ? 'Manuscript Deleted' : 'Manuscript Deleted by Author'}</h1>
      <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#3D3229;">Hello ${safeRecipient},</p>
      <p style="margin:0;font-size:15px;line-height:1.6;color:#3D3229;">${leadHtml}</p>
      ${reasonHtml}
      <p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #EFE8DC;font-family:Arial,sans-serif;font-size:12px;color:#7C7064;">
        This is an automated notice from InkRoute Africa.
      </p>
    </div>
  </body>
</html>`;

  return sendEmail({ to: params.to, subject, text, html });
}
