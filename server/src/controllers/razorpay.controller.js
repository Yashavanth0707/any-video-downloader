const crypto = require("crypto");
const razorpay = require("../config/razorpay");
const supabaseAdmin = require("../config/supabase");
const razorpayService = require("../services/razorpay.service");
const { PORT } = require("../config");

async function webhook(req, res, next) {
  if (!razorpay || !supabaseAdmin) {
    return res.status(501).json({ error: "Razorpay/Supabase not configured" });
  }

  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const signature = req.headers["x-razorpay-signature"];

  // Verify webhook signature using HMAC-SHA256
  const expectedSignature = crypto
    .createHmac("sha256", webhookSecret)
    .update(req.body)
    .digest("hex");

  if (signature !== expectedSignature) {
    console.error("[Webhook] Signature verification failed");
    return res.status(400).send("Webhook Error");
  }

  let event;
  try {
    event = JSON.parse(req.body.toString());
  } catch (err) {
    console.error("[Webhook] Invalid JSON:", err.message);
    return res.status(400).send("Invalid payload");
  }

  try {
    await razorpayService.handleWebhookEvent(event);
  } catch (err) {
    console.error("[Webhook] Handler error:", err.message);
  }

  res.json({ received: true });
}

async function createSubscription(req, res, next) {
  if (!razorpay || !supabaseAdmin) {
    return res
      .status(501)
      .json({ error: "Razorpay/Supabase not configured. Add keys to server/.env" });
  }

  const { userId, email, plan } = req.body;
  if (!userId || !plan) {
    return res.status(400).json({ error: "Missing userId or plan" });
  }

  try {
    const url = await razorpayService.createSubscription(userId, email, plan, PORT);
    res.json({ url });
  } catch (err) {
    console.error("[Razorpay] Subscription error:", err.message);
    res.status(err.status || 500).json({ error: err.message || "Failed to create subscription" });
  }
}

module.exports = { webhook, createSubscription };
