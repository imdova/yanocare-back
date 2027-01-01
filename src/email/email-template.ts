import type { Email } from './email-sender.js';

/** The brand colours. Email apps cannot read the website's design tokens. */
const color = {
  primary: '#07684c',
  surface: '#f6fbf8',
  soft: '#e6f8ef',
  ink: '#16231e',
  muted: '#55665f',
  line: '#d5e3dc',
};
const font = "font-family:'IBM Plex Sans Arabic',Tahoma,Arial,sans-serif";
const footer =
  'الرسالة دي من يانو كير عشان حساب الشغل بتاعك. لو مش إنت اللي طلبتها، سيبها ومحدش هيدخل على حسابك.';

/** One design for every email: the logo, a card with one action, and a footer. */
export function toHtml(
  { subject, lines, action }: Email,
  siteUrl: string,
): string {
  const logo = new URL('/brand/yano-care-email.png', siteUrl).href;
  const paragraphs = lines
    .map(
      (line) =>
        `<p style="margin:0 0 14px;font-size:16px;line-height:1.8;color:${color.ink}">${escape(line)}</p>`,
    )
    .join('');
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(subject)}</title></head>
<body style="margin:0;padding:0;background:${color.surface};${font}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${color.surface}"><tr><td align="center" style="padding:28px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="rtl" style="max-width:520px;${font}">
<tr><td align="right" style="padding:0 4px 18px"><a href="${escape(siteUrl)}"><img src="${escape(logo)}" width="145" height="35" alt="Yano Care" style="display:block;border:0"></a></td></tr>
<tr><td align="right" style="background:#ffffff;border:1px solid ${color.line};border-radius:16px;padding:28px 24px">
<h1 style="margin:0 0 14px;font-size:22px;line-height:1.5;color:${color.ink}">${escape(subject)}</h1>
${paragraphs}${actionHtml(action)}
</td></tr>
<tr><td align="right" style="padding:18px 4px 0;font-size:13px;line-height:1.8;color:${color.muted}">${footer}<br><a href="${escape(siteUrl)}" style="color:${color.primary}">${escape(new URL(siteUrl).host)}</a></td></tr>
</table></td></tr></table></body></html>`;
}

export function toText({ lines, action }: Email): string {
  const important =
    'code' in action ? action.code : `${action.label}: ${action.url}`;
  return [...lines, important, footer].join('\n\n');
}

function actionHtml(action: Email['action']): string {
  if ('code' in action) {
    return `<p dir="ltr" style="margin:8px 0 0;padding:16px;border-radius:12px;background:${color.soft};text-align:center;font-size:32px;font-weight:bold;letter-spacing:8px;color:${color.primary}">${escape(action.code)}</p>`;
  }
  return `<p style="margin:8px 0 0"><a href="${escape(action.url)}" style="display:block;padding:14px 20px;border-radius:12px;background:${color.primary};color:#ffffff;text-align:center;text-decoration:none;font-size:16px;font-weight:bold">${escape(action.label)}</a></p>`;
}

const entities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
};
const escape = (text: string) => text.replace(/[&<>"]/g, (c) => entities[c]);
