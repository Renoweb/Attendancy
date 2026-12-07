/*
 * Overtime alert email sent to admins (see app/api/check-hours/route.js).
 *
 * Email clients are strict: layout is tables + inline styles only, no flexbox,
 * no external CSS or images, so it renders the same in Gmail, Outlook and Apple Mail.
 */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

const fmtHM = (minutes) => {
  const m = Math.round(minutes)
  const h = Math.floor(m / 60)
  const r = m % 60
  return r ? `${h}h ${String(r).padStart(2, '0')}m` : `${h}h`
}

const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || '?'

/**
 * @param {object} p
 * @param {string} p.name           employee name
 * @param {number} p.totalMinutes   minutes worked this week
 * @param {number} p.thresholdHours alert threshold (35)
 * @param {string} p.weekLabel      e.g. "Dec 1 – Dec 7, 2026"
 * @param {{label:string, date:string, minutes:number}[]} p.days  Mon..Sun
 * @param {string} [p.url]          link to the employee's page in the app
 */
export function overtimeEmail({ name, totalMinutes, thresholdHours = 35, weekLabel, days = [], url }) {
  const hours = totalMinutes / 60
  const overMinutes = Math.max(0, totalMinutes - thresholdHours * 60)
  const pctOfLimit = Math.round((hours / thresholdHours) * 100)
  const maxDay = Math.max(60, ...days.map((d) => d.minutes))
  const daysWorked = days.filter((d) => d.minutes > 0).length
  const safeName = esc(name)

  const subject = `Overtime alert: ${name} has worked ${hours.toFixed(1)}h this week`
  const text = `${name} has exceeded ${thresholdHours} hours this week (${hours.toFixed(2)} hours so far).` +
    (url ? `\n\nView in Renobase: ${url}` : '')

  const dayRows = days.map((d) => {
    const w = d.minutes ? Math.max(3, Math.round((d.minutes / maxDay) * 100)) : 0
    const color = d.minutes >= 9 * 60 ? '#ea580c' : '#475569'
    return `
      <tr>
        <td style="padding:6px 0;width:44px;font-size:13px;color:#64748b;font-weight:600;">${esc(d.label)}</td>
        <td style="padding:6px 12px 6px 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">
            <tr>
              ${w ? `<td width="${w}%" height="10" bgcolor="${color}" style="background:${color};border-radius:6px;font-size:0;line-height:0;">&nbsp;</td>` : ''}
              <td width="${100 - w}%" height="10" style="font-size:0;line-height:0;">
                ${w ? '&nbsp;' : '<div style="height:10px;border-radius:6px;background:#f1f5f9;font-size:0;line-height:0;">&nbsp;</div>'}
              </td>
            </tr>
          </table>
        </td>
        <td style="padding:6px 0;width:70px;text-align:right;font-size:13px;color:${d.minutes ? '#0f172a' : '#94a3b8'};font-weight:600;white-space:nowrap;">${d.minutes ? fmtHM(d.minutes) : '—'}</td>
      </tr>`
  }).join('')

  const progressW = Math.min(100, Math.round((thresholdHours / Math.max(hours, thresholdHours)) * 100))

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${safeName} has logged ${fmtHM(totalMinutes)} this week, ${fmtHM(overMinutes)} over the ${thresholdHours}h limit.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f1f5f9" style="background:#f1f5f9;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">

          <!-- Brand -->
          <tr>
            <td style="padding:0 4px 16px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="36" height="36" align="center" valign="middle" bgcolor="#0f172a" style="background:#0f172a;border-radius:10px;color:#ffffff;font-size:17px;font-weight:700;">R</td>
                  <td style="padding-left:10px;font-size:16px;font-weight:700;color:#0f172a;letter-spacing:-0.2px;">Renobase</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Card -->
          <tr>
            <td bgcolor="#ffffff" style="background:#ffffff;border-radius:20px;border:1px solid #e2e8f0;overflow:hidden;">

              <!-- Header band -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td bgcolor="#c2410c" style="background:#c2410c;background-image:linear-gradient(135deg,#ea580c 0%,#dc2626 100%);border-radius:20px 20px 0 0;padding:28px 28px 26px;">
                    <span style="display:inline-block;padding:5px 12px;border-radius:999px;background:rgba(255,255,255,0.18);color:#ffffff;font-size:12px;font-weight:700;letter-spacing:0.4px;text-transform:uppercase;">&#9888;&#65039; Overtime alert</span>
                    <h1 style="margin:14px 0 6px;font-size:24px;line-height:1.25;color:#ffffff;font-weight:700;letter-spacing:-0.3px;">${safeName} has crossed ${thresholdHours} hours this week</h1>
                    <p style="margin:0;font-size:14px;color:#ffedd5;">Week of ${esc(weekLabel)}</p>
                  </td>
                </tr>
              </table>

              <!-- Person + big number -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="padding:24px 28px 8px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td width="48" valign="middle">
                          <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                            <td width="48" height="48" align="center" valign="middle" bgcolor="#ffedd5" style="background:#ffedd5;border-radius:999px;color:#c2410c;font-size:16px;font-weight:700;">${esc(initials(name))}</td>
                          </tr></table>
                        </td>
                        <td valign="middle" style="padding-left:14px;">
                          <div style="font-size:16px;font-weight:700;color:#0f172a;">${safeName}</div>
                          <div style="font-size:13px;color:#64748b;margin-top:2px;">Worked on ${daysWorked} ${daysWorked === 1 ? 'day' : 'days'} this week</div>
                        </td>
                        <td align="right" valign="middle">
                          <div style="font-size:34px;line-height:1;font-weight:800;color:#0f172a;letter-spacing:-1px;">${hours.toFixed(1)}<span style="font-size:16px;color:#94a3b8;font-weight:600;">h</span></div>
                          <div style="font-size:12px;color:#64748b;margin-top:4px;">this week</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <!-- Progress vs limit -->
                <tr>
                  <td style="padding:16px 28px 4px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">
                      <tr>
                        <td width="${progressW}%" height="12" bgcolor="#334155" style="background:#334155;border-radius:${progressW === 100 ? '8px' : '8px 0 0 8px'};font-size:0;line-height:0;">&nbsp;</td>
                        ${progressW < 100 ? `<td width="${100 - progressW}%" height="12" bgcolor="#ea580c" style="background:#ea580c;border-radius:0 8px 8px 0;font-size:0;line-height:0;">&nbsp;</td>` : ''}
                      </tr>
                    </table>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;">
                      <tr>
                        <td style="font-size:12px;color:#64748b;"><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:#334155;margin-right:6px;"></span>Up to ${thresholdHours}h limit</td>
                        <td align="right" style="font-size:12px;color:#c2410c;font-weight:600;"><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:#ea580c;margin-right:6px;"></span>${fmtHM(overMinutes)} over</td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <!-- Stat tiles -->
                <tr>
                  <td style="padding:20px 28px 4px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td width="33%" style="padding-right:6px;">
                          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:12px 14px;">
                            <div style="font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:0.4px;font-weight:600;">Total</div>
                            <div style="font-size:18px;font-weight:700;color:#0f172a;margin-top:4px;">${fmtHM(totalMinutes)}</div>
                          </div>
                        </td>
                        <td width="33%" style="padding:0 3px;">
                          <div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:14px;padding:12px 14px;">
                            <div style="font-size:11px;color:#c2410c;text-transform:uppercase;letter-spacing:0.4px;font-weight:600;">Over limit</div>
                            <div style="font-size:18px;font-weight:700;color:#c2410c;margin-top:4px;">+${fmtHM(overMinutes)}</div>
                          </div>
                        </td>
                        <td width="33%" style="padding-left:6px;">
                          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:12px 14px;">
                            <div style="font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:0.4px;font-weight:600;">Of limit</div>
                            <div style="font-size:18px;font-weight:700;color:#0f172a;margin-top:4px;">${pctOfLimit}%</div>
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <!-- Daily breakdown -->
                ${days.length ? `
                <tr>
                  <td style="padding:24px 28px 4px;">
                    <div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:6px;">Hours by day</div>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${dayRows}
                    </table>
                    <div style="font-size:11px;color:#94a3b8;margin-top:6px;">Orange bars are days over 9 hours.</div>
                  </td>
                </tr>` : ''}

                <!-- CTA -->
                <tr>
                  <td style="padding:24px 28px 28px;">
                    ${url ? `
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td bgcolor="#0f172a" style="background:#0f172a;border-radius:12px;">
                          <a href="${esc(url)}" target="_blank" style="display:inline-block;padding:12px 22px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">View ${safeName}'s attendance &rarr;</a>
                        </td>
                      </tr>
                    </table>` : ''}
                    <p style="margin:16px 0 0;font-size:13px;line-height:1.6;color:#64748b;">
                      Long weeks add up. A quick check-in on workload or time off can help keep things sustainable.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td align="center" style="padding:20px 16px 0;font-size:12px;line-height:1.6;color:#94a3b8;">
              Sent automatically by <strong style="color:#64748b;">Renobase</strong> when someone passes ${thresholdHours} hours in a week.<br>
              You're receiving this because you're an admin. One alert per person per week.
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`

  return { subject, text, html }
}
