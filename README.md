# EcommPulse — Production Setup

Real-time ecommerce platform monitoring. Scans every 15 minutes, fires email alerts the moment something breaks.

---

## Stack

| Layer | Service | Purpose |
|---|---|---|
| Hosting + Cron | **Vercel** | Deploys the app, runs the 15-min scan |
| Storage | **Vercel KV** (Redis) | Stores scan results, subscribers, alert history |
| Email | **Resend** | Sends incident alerts + welcome emails |
| AI + Web Search | **Anthropic Claude** | Scrapes and analyses platform status |

---

## Deploy in 4 Steps

### 1. Clone and push to GitHub

```bash
git init
git add .
git commit -m "initial commit"
gh repo create ecommpulse --private --push
```

### 2. Deploy to Vercel

```bash
npm i -g vercel
vercel
```

Follow the prompts. When asked about the framework, select **Next.js**.

### 3. Add Vercel KV storage

```bash
vercel storage add
# Select: KV (Redis)
# Name it: ecommpulse-kv
# Link to your project
```

This auto-populates `KV_URL`, `KV_REST_API_URL`, and the token vars in your Vercel environment.

### 4. Set environment variables

In **Vercel Dashboard → Your Project → Settings → Environment Variables**, add:

| Variable | Where to get it |
|---|---|
| `ANTHROPIC_API_KEY` | [console.anthropic.com/keys](https://console.anthropic.com/keys) |
| `RESEND_API_KEY` | [resend.com/api-keys](https://resend.com/api-keys) |
| `CRON_SECRET` | Run `openssl rand -base64 32` in your terminal |
| `NEXT_PUBLIC_APP_URL` | Your Vercel deployment URL |

KV vars are added automatically in step 3.

---

## Setting Up Resend

1. Sign up at [resend.com](https://resend.com)
2. Add and verify your sending domain (e.g. `ecommpulse.io`)
3. Update the `FROM` address in `lib/email.js` to use your domain
4. Copy your API key into Vercel env vars

If you don't have a domain yet, Resend lets you send from `onboarding@resend.dev` for testing.

---

## How the Cron Works

`vercel.json` schedules `/api/cron/scan` to run every 15 minutes:

```json
{
  "crons": [{ "path": "/api/cron/scan", "schedule": "*/15 * * * *" }]
}
```

Vercel sends an `Authorization: Bearer <CRON_SECRET>` header with each request — the endpoint validates this before running.

**Each scan:**
1. Hits official status pages (Shopify, Meta, Stripe, etc.) via Claude + web search
2. Scrapes Reddit r/shopify and Shopify Community forums for anomaly patterns
3. Diffs against the previous scan to find new incidents
4. Fires alert emails only for new critical/warning incidents
5. Deduplicates — same incident never triggers two emails

---

## Manually Triggering a Scan

```bash
# Locally
curl -X POST http://localhost:3000/api/cron/scan \
  -H "Authorization: Bearer $CRON_SECRET"

# Production
curl -X POST https://your-app.vercel.app/api/cron/scan \
  -H "Authorization: Bearer your-cron-secret"
```

---

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/scan` | Latest scan results |
| `GET` | `/api/scan?history=true` | Latest + 24h rolling history |
| `POST` | `/api/subscribe` | Add email subscriber |
| `POST` | `/api/cron/scan` | Trigger manual scan (requires auth) |

### Subscribe example

```bash
curl -X POST https://your-app.vercel.app/api/subscribe \
  -H "Content-Type: application/json" \
  -d '{"email": "koby@ecommerceequation.com", "platform": "all"}'
```

Platform options: `all`, `shopify`, `meta-ads`, `google-ads`, `klaviyo`, `stripe`, `paypal`, `tiktok-ads`, `recharge`

---

## Wire the Frontend to the Backend

Update the subscribe button in `ecomm-monitor.jsx` to POST to your API:

```js
// Replace the local subscribed state with a real API call:
const handleSubscribe = async () => {
  if (!email.includes("@")) return;
  const res = await fetch("/api/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, platform: "all" }),
  });
  if (res.ok) setSubscribed(true);
};
```

And load scan data on mount:

```js
useEffect(() => {
  fetch("/api/scan")
    .then(r => r.json())
    .then(data => {
      if (data.scan?.incidents) setIncidents(data.scan.incidents);
      if (data.scan?.community) setCommunitySignals(data.scan.community);
    });
}, []);
```

---

## Costs (Approximate)

| Service | Free tier | Paid |
|---|---|---|
| Vercel | Unlimited cron on Pro ($20/mo) | Hobby tier limits crons |
| Vercel KV | 30,000 req/mo free | $0.20/100k after |
| Resend | 3,000 emails/mo free | $20/mo for 50k |
| Anthropic | Pay per use | ~$0.10–0.30 per full scan |

At 15-min intervals = 96 scans/day = ~$10–30/day in Claude API costs depending on response length. Consider bumping to 30-min intervals to halve that.

---

## Local Development

```bash
cp .env.example .env.local
# Fill in your keys

npm install
npm run dev

# Test the cron locally:
npm run scan:test
```
