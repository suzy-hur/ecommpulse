import { runPlatformScan } from "../../lib/scanner";
import { saveScan, getLatestScan, getSubscribers, markIncidentAlerted, wasIncidentAlerted } from "../../lib/store";
import { sendIncidentAlert } from "../../lib/email";

/**
 * POST /api/cron/scan
 *
 * Triggered by Vercel Cron every 15 minutes (configured in vercel.json).
 * Also callable manually via POST with the CRON_SECRET header for testing.
 *
 * Flow:
 *  1. Run full platform scan (official sources + community)
 *  2. Save results to KV store
 *  3. Diff against previous scan to find NEW/escalated incidents
 *  4. For each new critical/warning incident — fire alert emails
 *  5. Mark alerted incidents to prevent duplicate emails
 */
export default async function handler(req, res) {
  // Auth: Vercel cron sends Authorization header, manual calls need CRON_SECRET
  const authHeader = req.headers.authorization;
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const startTime = Date.now();
  console.log(`[EcommPulse Cron] Scan started at ${new Date().toISOString()}`);

  try {
    // 1. Get previous scan for diffing
    const previousScan = await getLatestScan();
    const previousIncidentKeys = new Set(
      (previousScan?.incidents || []).map(i => incidentKey(i))
    );

    // 2. Run the scan
    const scan = await runPlatformScan();

    // 3. Save results
    await saveScan(scan);

    // 4. Find new incidents not seen in previous scan
    const newIncidents = (scan.incidents || []).filter(incident => {
      const key = incidentKey(incident);
      return (
        (incident.status === "active" || incident.status === "monitoring") &&
        (incident.severity === "critical" || incident.severity === "warning") &&
        !previousIncidentKeys.has(key)
      );
    });

    console.log(`[EcommPulse Cron] Found ${newIncidents.length} new incidents, ${scan.incidents?.length || 0} total`);

    // 5. Send alerts for new incidents (skip already-alerted ones)
    let totalAlerted = 0;
    const alertResults = [];

    for (const incident of newIncidents) {
      const key = incidentKey(incident);
      const alreadyAlerted = await wasIncidentAlerted(key);

      if (alreadyAlerted) {
        console.log(`[EcommPulse Cron] Skipping already-alerted: ${key}`);
        continue;
      }

      // Get subscribers interested in this platform (or "all")
      const subscribers = await getSubscribers(incident.platform);

      if (subscribers.length > 0) {
        const result = await sendIncidentAlert({ incident, subscribers });
        alertResults.push({ incident: key, ...result });
        totalAlerted += result.sent;
        console.log(`[EcommPulse Cron] Alert sent for "${incident.title}" → ${result.sent} emails`);
      }

      // Mark as alerted regardless (avoids re-alerting even if 0 subscribers)
      await markIncidentAlerted(key);
    }

    const duration = Date.now() - startTime;
    console.log(`[EcommPulse Cron] Scan complete in ${duration}ms. ${totalAlerted} alert emails sent.`);

    return res.status(200).json({
      ok: true,
      scannedAt: scan.scannedAt,
      incidentsFound: scan.incidents?.length || 0,
      newIncidents: newIncidents.length,
      alertsSent: totalAlerted,
      durationMs: duration,
      alertResults,
    });

  } catch (err) {
    console.error("[EcommPulse Cron] Fatal error:", err);
    return res.status(500).json({ error: err.message });
  }
}

/**
 * Builds a stable deduplication key for an incident.
 * Uses platform + first 40 chars of title (lowercased).
 */
function incidentKey(incident) {
  return `${incident.platform}:${incident.title.toLowerCase().slice(0, 40).replace(/\s+/g, "-")}`;
}
