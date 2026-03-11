import { kv } from "@vercel/kv";

const KEYS = {
  LATEST_SCAN: "scan:latest",
  SCAN_HISTORY: "scan:history",
  SUBSCRIBERS: "subscribers",
  ALERTED_INCIDENTS: "alerted:incidents",
};

const MAX_HISTORY = 96; // 24 hours at 15-min intervals

/**
 * Saves the latest scan result and appends to rolling history.
 */
export async function saveScan(scan) {
  const entry = { ...scan, savedAt: new Date().toISOString() };

  await kv.set(KEYS.LATEST_SCAN, entry);

  // Append to history, keep last 96 entries (24hrs)
  const history = (await kv.get(KEYS.SCAN_HISTORY)) || [];
  history.unshift({ scannedAt: entry.scannedAt, overallStatus: entry.official?.overallStatus, incidentCount: entry.incidents?.length });
  await kv.set(KEYS.SCAN_HISTORY, history.slice(0, MAX_HISTORY));
}

/**
 * Gets the most recent scan result.
 */
export async function getLatestScan() {
  return kv.get(KEYS.LATEST_SCAN);
}

/**
 * Gets the rolling history (lightweight — just timestamps + status).
 */
export async function getScanHistory() {
  return (await kv.get(KEYS.SCAN_HISTORY)) || [];
}

/**
 * Adds a subscriber email.
 * Stores as { email, platform: "all"|platformId, createdAt, confirmed: false }
 */
export async function addSubscriber({ email, platform = "all" }) {
  const subscribers = (await kv.get(KEYS.SUBSCRIBERS)) || [];
  const exists = subscribers.find(s => s.email === email);
  if (exists) return { alreadySubscribed: true };

  subscribers.push({
    email,
    platform,
    createdAt: new Date().toISOString(),
    confirmed: false,
  });

  await kv.set(KEYS.SUBSCRIBERS, subscribers);
  return { success: true };
}

/**
 * Confirms a subscriber's email via token.
 */
export async function confirmSubscriber(email) {
  const subscribers = (await kv.get(KEYS.SUBSCRIBERS)) || [];
  const updated = subscribers.map(s =>
    s.email === email ? { ...s, confirmed: true } : s
  );
  await kv.set(KEYS.SUBSCRIBERS, updated);
}

/**
 * Returns all confirmed subscribers (optionally filtered by platform).
 */
export async function getSubscribers(platform = null) {
  const subscribers = (await kv.get(KEYS.SUBSCRIBERS)) || [];
  return subscribers.filter(s =>
    s.confirmed && (!platform || s.platform === "all" || s.platform === platform)
  );
}

/**
 * Tracks which incident IDs have already triggered alerts to avoid spam.
 */
export async function markIncidentAlerted(incidentKey) {
  const alerted = (await kv.get(KEYS.ALERTED_INCIDENTS)) || {};
  alerted[incidentKey] = new Date().toISOString();
  // Clean up entries older than 48 hours
  const cutoff = Date.now() - 48 * 60 * 60 * 1000;
  for (const [key, ts] of Object.entries(alerted)) {
    if (new Date(ts).getTime() < cutoff) delete alerted[key];
  }
  await kv.set(KEYS.ALERTED_INCIDENTS, alerted);
}

export async function wasIncidentAlerted(incidentKey) {
  const alerted = (await kv.get(KEYS.ALERTED_INCIDENTS)) || {};
  return !!alerted[incidentKey];
}
