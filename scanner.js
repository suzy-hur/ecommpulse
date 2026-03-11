import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

/**
 * Runs a full platform scan using Claude + web search.
 * Checks official status pages, community forums, and Reddit.
 * Returns structured incident + signal data.
 */
export async function runPlatformScan() {
  const [officialScan, communityScan] = await Promise.allSettled([
    scanOfficialSources(),
    scanCommunitySources(),
  ]);

  const official = officialScan.status === "fulfilled" ? officialScan.value : null;
  const community = communityScan.status === "fulfilled" ? communityScan.value : null;

  return {
    scannedAt: new Date().toISOString(),
    official,
    community,
    incidents: mergeAndDeduplicate(official, community),
  };
}

async function scanOfficialSources() {
  const response = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 2000,
    tools: [{ type: "web_search_20250305", name: "web_search" }],
    system: `You are an ecommerce platform reliability analyst. Search official status pages and changelogs for current issues across: Shopify, WooCommerce, BigCommerce, Klaviyo, Meta Ads, Google Ads, TikTok Ads, Stripe, PayPal, ReCharge.

Return ONLY valid JSON (no markdown):
{
  "overallStatus": "critical|warning|stable",
  "summary": "2-3 sentences on current platform health",
  "incidents": [
    {
      "platform": "shopify|woocommerce|bigcommerce|klaviyo|meta-ads|google-ads|tiktok-ads|stripe|paypal|recharge",
      "platformName": "Human readable name",
      "title": "Short incident title",
      "summary": "What is happening and who is affected",
      "severity": "critical|warning|info",
      "status": "active|monitoring|resolved",
      "impact": "What functionality is broken",
      "affectedStores": "Who is impacted",
      "moneyAtRisk": "Revenue impact estimate",
      "officialStatus": "What the platform has officially said",
      "source": "URL or source name",
      "tags": ["tag1", "tag2"]
    }
  ]
}`,
    messages: [{
      role: "user",
      content: "Search Shopify status page (status.shopify.com), Meta Business status, Google Ads status, Stripe status (status.stripe.com), and PayPal status for any active incidents or degraded services right now.",
    }],
  });

  const text = response.content.map(c => c.type === "text" ? c.text : "").join("");
  return JSON.parse(text.replace(/```json|```/g, "").trim());
}

async function scanCommunitySources() {
  const response = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 2000,
    tools: [{ type: "web_search_20250305", name: "web_search" }],
    system: `You are an anomaly detection analyst for ecommerce platforms. Search Reddit r/shopify and Shopify Community forums for repeated complaints indicating a platform problem.

Return ONLY valid JSON (no markdown):
{
  "verdict": "One sentence on what community data shows right now",
  "newAnomalies": number,
  "totalSignals": number,
  "signals": [
    {
      "title": "Short problem description",
      "detail": "What merchants are saying",
      "source": "reddit|shopify_community|both",
      "postCount": number,
      "firstSeen": "e.g. 2 hours ago",
      "matchesKnownIncident": true|false,
      "severity": "critical|warning|low",
      "url": "most relevant thread URL or null",
      "platform": "shopify|meta-ads|etc"
    }
  ]
}`,
    messages: [{
      role: "user",
      content: "Search Reddit r/shopify (reddit.com/r/shopify/new) and Shopify Community forums (community.shopify.com) for posts from the last 24 hours reporting bugs, errors, checkout failures, conversion drops, or broken functionality. Find patterns where multiple merchants report the same issue.",
    }],
  });

  const text = response.content.map(c => c.type === "text" ? c.text : "").join("");
  return JSON.parse(text.replace(/```json|```/g, "").trim());
}

function mergeAndDeduplicate(official, community) {
  const incidents = [...(official?.incidents || [])];

  // Promote unmatched community signals into new incidents
  for (const signal of community?.signals || []) {
    if (!signal.matchesKnownIncident && signal.severity !== "low") {
      const alreadyExists = incidents.some(
        i => i.platform === signal.platform &&
             i.title.toLowerCase().includes(signal.title.toLowerCase().slice(0, 20))
      );
      if (!alreadyExists) {
        incidents.push({
          platform: signal.platform || "shopify",
          platformName: signal.platform === "reddit" ? "Shopify" : signal.platform || "Shopify",
          title: `[Community Signal] ${signal.title}`,
          summary: signal.detail,
          severity: signal.severity === "critical" ? "critical" : "warning",
          status: "monitoring",
          impact: "Reported by merchants — not yet confirmed by platform",
          affectedStores: `~${signal.postCount || "multiple"} merchants reporting`,
          moneyAtRisk: "Unknown — monitoring",
          officialStatus: "No official acknowledgement",
          source: signal.url || `${signal.source} community`,
          tags: ["community-reported", "unverified"],
          communitySignal: true,
        });
      }
    }
  }

  return incidents;
}
