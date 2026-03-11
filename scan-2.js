import { getLatestScan, getScanHistory } from "../../lib/store";

/**
 * GET /api/scan
 *
 * Returns the latest stored scan result + rolling history.
 * Used by the frontend to load data without triggering a new scan.
 *
 * Query params:
 *   ?history=true  — includes rolling 24h history (default: false)
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const latest = await getLatestScan();

    if (!latest) {
      return res.status(200).json({
        ok: true,
        scan: null,
        message: "No scan data yet. Trigger a scan via /api/cron/scan.",
      });
    }

    const response = { ok: true, scan: latest };

    if (req.query.history === "true") {
      response.history = await getScanHistory();
    }

    // Cache for 5 minutes on CDN edge
    res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=60");
    return res.status(200).json(response);

  } catch (err) {
    console.error("[Scan API] Error:", err);
    return res.status(500).json({ error: "Failed to load scan data" });
  }
}
