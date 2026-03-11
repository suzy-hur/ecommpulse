import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);

const FROM = "EcommPulse Alerts <alerts@ecommpulse.io>";
const BRAND_COLOR = "#FF4444";

/**
 * Sends an alert email for a new or escalating incident.
 */
export async function sendIncidentAlert({ incident, subscribers }) {
  if (!subscribers?.length) return { sent: 0 };

  const severityLabel = {
    critical: "🔴 CRITICAL",
    warning: "🟡 WARNING",
    info: "🔵 INFO",
  }[incident.severity] || "🔵 INFO";

  const subject = `${severityLabel}: ${incident.platformName} — ${incident.title}`;
  const html = buildIncidentEmail(incident);

  const results = await Promise.allSettled(
    subscribers.map(sub =>
      resend.emails.send({
        from: FROM,
        to: sub.email,
        subject,
        html,
        tags: [
          { name: "type", value: "incident_alert" },
          { name: "platform", value: incident.platform },
          { name: "severity", value: incident.severity },
        ],
      })
    )
  );

  const sent = results.filter(r => r.status === "fulfilled").length;
  const failed = results.filter(r => r.status === "rejected").length;

  return { sent, failed };
}

/**
 * Sends a welcome/confirmation email to a new subscriber.
 */
export async function sendWelcomeEmail({ email, platform }) {
  const platformLabel = platform === "all" ? "all platforms" : platform;

  await resend.emails.send({
    from: FROM,
    to: email,
    subject: "You're on the EcommPulse watchlist ⚡",
    html: buildWelcomeEmail({ email, platformLabel }),
    tags: [{ name: "type", value: "welcome" }],
  });
}

/**
 * Sends a daily digest of the last 24 hours of incidents.
 */
export async function sendDailyDigest({ subscribers, incidents, scanHistory }) {
  if (!subscribers?.length || !incidents?.length) return { sent: 0 };

  const subject = incidents.some(i => i.severity === "critical")
    ? `⚠️ EcommPulse Daily Digest — ${incidents.length} incidents in the last 24h`
    : `📊 EcommPulse Daily Digest — ${incidents.length} incidents logged`;

  const html = buildDigestEmail({ incidents, scanHistory });

  const results = await Promise.allSettled(
    subscribers.map(sub =>
      resend.emails.send({ from: FROM, to: sub.email, subject, html, tags: [{ name: "type", value: "digest" }] })
    )
  );

  return {
    sent: results.filter(r => r.status === "fulfilled").length,
    failed: results.filter(r => r.status === "rejected").length,
  };
}

// ─── Email Templates ────────────────────────────────────────────────────────

function buildIncidentEmail(incident) {
  const severityColor = { critical: "#FF4444", warning: "#FF8C00", info: "#00BFFF" }[incident.severity] || "#888";
  const statusColor = { active: "#FF4444", monitoring: "#FF8C00", resolved: "#00CC66" }[incident.status] || "#888";

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>EcommPulse Alert</title>
</head>
<body style="margin:0;padding:0;background:#0A0A0A;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0A0A0A;padding:32px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;">

        <!-- Header -->
        <tr><td style="padding-bottom:24px;">
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td>
                <span style="display:inline-block;background:${BRAND_COLOR};border-radius:6px;width:28px;height:28px;text-align:center;line-height:28px;font-size:14px;vertical-align:middle;">⚡</span>
                <span style="color:#E0E0E0;font-weight:800;font-size:16px;vertical-align:middle;margin-left:8px;letter-spacing:-0.02em;">EcommPulse</span>
              </td>
              <td align="right">
                <span style="font-family:'Courier New',monospace;font-size:10px;color:#333;letter-spacing:0.1em;">INCIDENT ALERT</span>
              </td>
            </tr>
          </table>
        </td></tr>

        <!-- Severity bar -->
        <tr><td style="padding-bottom:20px;">
          <div style="background:${severityColor}18;border:1px solid ${severityColor}33;border-left:4px solid ${severityColor};border-radius:6px;padding:14px 18px;">
            <div style="font-family:'Courier New',monospace;font-size:10px;color:${severityColor};letter-spacing:0.12em;font-weight:700;margin-bottom:6px;">${incident.severity.toUpperCase()} — ${incident.platformName.toUpperCase()}</div>
            <div style="color:#F0F0F0;font-size:18px;font-weight:700;line-height:1.4;">${incident.title}</div>
          </div>
        </td></tr>

        <!-- Summary -->
        <tr><td style="padding-bottom:20px;">
          <div style="background:#111;border:1px solid #1E1E1E;border-radius:8px;padding:18px;">
            <p style="color:#AAA;font-size:14px;line-height:1.7;margin:0;">${incident.summary}</p>
          </div>
        </td></tr>

        <!-- Key facts -->
        <tr><td style="padding-bottom:20px;">
          <table width="100%" cellpadding="0" cellspacing="0" style="background:#0D0D0D;border:1px solid #1A1A1A;border-radius:8px;overflow:hidden;">
            ${buildFactRow("Status", `<span style="color:${statusColor};font-weight:600;">${incident.status.toUpperCase()}</span>`)}
            ${buildFactRow("Impact", incident.impact)}
            ${buildFactRow("Affected", incident.affectedStores)}
            ${buildFactRow("Money at Risk", `<span style="color:#FF6B35;font-weight:600;">${incident.moneyAtRisk}</span>`)}
            ${buildFactRow("Official Status", incident.officialStatus, true)}
          </table>
        </td></tr>

        <!-- CTA -->
        <tr><td style="padding-bottom:24px;text-align:center;">
          <a href="${process.env.NEXT_PUBLIC_APP_URL || "https://ecommpulse.io"}" style="display:inline-block;background:${BRAND_COLOR};color:#FFF;font-weight:700;font-size:14px;padding:12px 28px;border-radius:7px;text-decoration:none;letter-spacing:-0.01em;">
            View Full Details + Fix Plan →
          </a>
        </td></tr>

        <!-- Footer -->
        <tr><td style="border-top:1px solid #141414;padding-top:20px;">
          <p style="color:#2A2A2A;font-size:11px;font-family:'Courier New',monospace;margin:0;">
            ECOMMPULSE · REAL-TIME PLATFORM MONITORING<br>
            <a href="${process.env.NEXT_PUBLIC_APP_URL}/unsubscribe" style="color:#333;text-decoration:none;">Unsubscribe</a> · Detected at ${new Date().toUTCString()}
          </p>
        </td></tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function buildFactRow(label, value, isLast = false) {
  return `<tr>
    <td style="padding:10px 16px;border-bottom:${isLast ? "none" : "1px solid #141414"};width:120px;font-family:'Courier New',monospace;font-size:10px;color:#444;letter-spacing:0.08em;text-transform:uppercase;vertical-align:top;">${label}</td>
    <td style="padding:10px 16px;border-bottom:${isLast ? "none" : "1px solid #141414"};font-size:13px;color:#888;">${value}</td>
  </tr>`;
}

function buildWelcomeEmail({ email, platformLabel }) {
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#0A0A0A;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0A0A0A;padding:40px 16px;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;">
        <tr><td style="padding-bottom:32px;text-align:center;">
          <div style="display:inline-block;background:${BRAND_COLOR};border-radius:10px;width:48px;height:48px;text-align:center;line-height:48px;font-size:22px;margin-bottom:16px;">⚡</div>
          <h1 style="color:#F0F0F0;font-size:24px;font-weight:800;margin:0 0 8px;letter-spacing:-0.02em;">You're on the watchlist.</h1>
          <p style="color:#555;font-size:14px;margin:0;">Monitoring <strong style="color:#888;">${platformLabel}</strong> for you</p>
        </td></tr>

        <tr><td style="background:#0D0D0D;border:1px solid #1A1A1A;border-radius:10px;padding:24px;margin-bottom:24px;">
          <p style="color:#777;font-size:14px;line-height:1.7;margin:0 0 16px;">Here's what happens next:</p>
          ${["We scan Shopify status pages, Meta Ads, community forums and Reddit every 15 minutes.", "The moment we detect an incident that could affect your revenue, you'll get an email like this one.", "Each alert includes an AI-generated fix plan so you know exactly what to do."].map((t, i) => `
          <div style="display:flex;gap:12px;margin-bottom:12px;">
            <div style="width:22px;height:22px;border-radius:50%;background:${BRAND_COLOR}18;border:1px solid ${BRAND_COLOR}33;text-align:center;line-height:22px;font-size:11px;color:${BRAND_COLOR};font-weight:800;flex-shrink:0;">${i + 1}</div>
            <p style="color:#666;font-size:13px;line-height:1.6;margin:0;">${t}</p>
          </div>`).join("")}
        </td></tr>

        <tr><td style="padding-top:24px;text-align:center;">
          <a href="${process.env.NEXT_PUBLIC_APP_URL || "https://ecommpulse.io"}" style="display:inline-block;background:${BRAND_COLOR};color:#FFF;font-weight:700;font-size:14px;padding:12px 28px;border-radius:7px;text-decoration:none;">Open Dashboard →</a>
        </td></tr>

        <tr><td style="padding-top:28px;">
          <p style="color:#222;font-size:11px;font-family:'Courier New',monospace;text-align:center;margin:0;">
            <a href="${process.env.NEXT_PUBLIC_APP_URL}/unsubscribe?email=${encodeURIComponent(email)}" style="color:#2A2A2A;text-decoration:none;">Unsubscribe</a>
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function buildDigestEmail({ incidents, scanHistory }) {
  const critical = incidents.filter(i => i.severity === "critical");
  const warnings = incidents.filter(i => i.severity === "warning");

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#0A0A0A;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0A0A0A;padding:32px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;">
        <tr><td style="padding-bottom:20px;">
          <span style="display:inline-block;background:${BRAND_COLOR};border-radius:6px;width:28px;height:28px;text-align:center;line-height:28px;font-size:14px;vertical-align:middle;">⚡</span>
          <span style="color:#E0E0E0;font-weight:800;font-size:16px;vertical-align:middle;margin-left:8px;">EcommPulse</span>
          <span style="float:right;font-family:'Courier New',monospace;font-size:10px;color:#333;letter-spacing:0.1em;line-height:28px;">24H DIGEST</span>
        </td></tr>

        <tr><td style="padding-bottom:20px;">
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td style="background:#FF444410;border:1px solid #FF444430;border-radius:6px;padding:14px;text-align:center;width:33%;">
                <div style="color:#FF4444;font-size:28px;font-weight:800;line-height:1;">${critical.length}</div>
                <div style="color:#555;font-size:10px;font-family:'Courier New',monospace;letter-spacing:0.1em;margin-top:4px;">CRITICAL</div>
              </td>
              <td style="width:8px;"></td>
              <td style="background:#FF8C0010;border:1px solid #FF8C0030;border-radius:6px;padding:14px;text-align:center;width:33%;">
                <div style="color:#FF8C00;font-size:28px;font-weight:800;line-height:1;">${warnings.length}</div>
                <div style="color:#555;font-size:10px;font-family:'Courier New',monospace;letter-spacing:0.1em;margin-top:4px;">WARNINGS</div>
              </td>
              <td style="width:8px;"></td>
              <td style="background:#00BFFF10;border:1px solid #00BFFF30;border-radius:6px;padding:14px;text-align:center;width:33%;">
                <div style="color:#00BFFF;font-size:28px;font-weight:800;line-height:1;">${scanHistory?.length || 0}</div>
                <div style="color:#555;font-size:10px;font-family:'Courier New',monospace;letter-spacing:0.1em;margin-top:4px;">SCANS RUN</div>
              </td>
            </tr>
          </table>
        </td></tr>

        ${incidents.slice(0, 8).map(i => {
          const c = { critical: "#FF4444", warning: "#FF8C00", info: "#00BFFF" }[i.severity] || "#888";
          return `<tr><td style="padding-bottom:8px;">
            <div style="background:#0D0D0D;border:1px solid #1A1A1A;border-left:3px solid ${c};border-radius:6px;padding:14px 16px;">
              <div style="font-family:'Courier New',monospace;font-size:10px;color:${c};letter-spacing:0.1em;margin-bottom:5px;">${i.severity.toUpperCase()} · ${i.platformName.toUpperCase()}</div>
              <div style="color:#CCC;font-size:13px;font-weight:600;margin-bottom:4px;">${i.title}</div>
              <div style="color:#555;font-size:12px;line-height:1.5;">${i.summary?.slice(0, 140)}...</div>
            </div>
          </td></tr>`;
        }).join("")}

        <tr><td style="padding-top:16px;text-align:center;">
          <a href="${process.env.NEXT_PUBLIC_APP_URL || "https://ecommpulse.io"}" style="display:inline-block;background:${BRAND_COLOR};color:#FFF;font-weight:700;font-size:14px;padding:12px 28px;border-radius:7px;text-decoration:none;">View Full Dashboard →</a>
        </td></tr>

        <tr><td style="padding-top:24px;border-top:1px solid #141414;">
          <p style="color:#222;font-size:11px;font-family:'Courier New',monospace;margin:0;text-align:center;">
            ECOMMPULSE DAILY DIGEST · <a href="${process.env.NEXT_PUBLIC_APP_URL}/unsubscribe" style="color:#2A2A2A;text-decoration:none;">Unsubscribe</a>
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}
