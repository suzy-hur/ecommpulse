import { addSubscriber } from "../../lib/store";
import { sendWelcomeEmail } from "../../lib/email";

/**
 * POST /api/subscribe
 * Body: { email: string, platform?: string }
 *
 * Adds a subscriber and sends a welcome email.
 * Platform can be "all" or a specific platform ID like "shopify".
 */
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { email, platform = "all" } = req.body;

  if (!email || !isValidEmail(email)) {
    return res.status(400).json({ error: "Valid email required" });
  }

  const validPlatforms = ["all", "shopify", "woocommerce", "bigcommerce", "klaviyo", "meta-ads", "google-ads", "tiktok-ads", "stripe", "paypal", "recharge"];
  if (!validPlatforms.includes(platform)) {
    return res.status(400).json({ error: "Invalid platform" });
  }

  try {
    const result = await addSubscriber({ email, platform });

    if (result.alreadySubscribed) {
      return res.status(200).json({ ok: true, message: "Already subscribed" });
    }

    // Fire welcome email (non-blocking — don't fail the subscription if email fails)
    sendWelcomeEmail({ email, platform }).catch(err =>
      console.error("[Subscribe] Welcome email failed:", err)
    );

    return res.status(200).json({ ok: true, message: "Subscribed successfully" });

  } catch (err) {
    console.error("[Subscribe] Error:", err);
    return res.status(500).json({ error: "Failed to subscribe" });
  }
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
