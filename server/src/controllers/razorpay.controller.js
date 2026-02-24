const crypto = require("crypto");
const razorpay = require("../config/razorpay");
const supabaseAdmin = require("../config/supabase");
const razorpayService = require("../services/razorpay.service");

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
    const { subscriptionId } = await razorpayService.createSubscription(userId, email, plan);
    res.json({ subscriptionId, keyId: process.env.RAZORPAY_KEY_ID });
  } catch (err) {
    const msg = err.error?.description || err.message || JSON.stringify(err);
    console.error("[Razorpay] Subscription error:", msg, err);
    res.status(err.statusCode || err.status || 500).json({ error: msg || "Failed to create subscription" });
  }
}

function checkoutPage(req, res) {
  const { subscription_id, key_id } = req.query;

  if (!subscription_id || !key_id) {
    return res.status(400).send("Missing parameters");
  }

  res.send(`<!DOCTYPE html>
<html><head><title>Checkout — Any Video Downloader</title>
<style>
*{box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#0f172a;color:#e2e8f0;display:flex;justify-content:center;align-items:center;height:100vh;margin:0}
.c{text-align:center;width:100%;max-width:400px;padding:0 16px}
.h{font-size:22px;font-weight:700;margin-bottom:8px;color:#f8fafc}
.sub{color:#94a3b8;font-size:13px;margin-bottom:24px}
.btn{padding:12px 32px;border:none;border-radius:8px;font-size:15px;font-weight:600;cursor:pointer;background:linear-gradient(135deg,#3b82f6,#2563eb);color:#fff}
.btn:hover{opacity:.9}
.btn:disabled{opacity:.5;cursor:not-allowed}
.msg{margin-top:16px;font-size:14px}
.ok{color:#86efac}
.err{color:#fca5a5}
.spinner{display:none;margin:20px auto;width:40px;height:40px;border:4px solid #334155;border-top:4px solid #3b82f6;border-radius:50%;animation:spin 1s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
</style>
<script src="https://checkout.razorpay.com/v1/checkout.js"></script>
</head>
<body>
<div class="c">
  <h1 class="h">Complete Payment</h1>
  <p class="sub">Click below to open Razorpay payment window.</p>
  <button id="btn" class="btn" onclick="openCheckout()">Pay Now</button>
  <div id="spinner" class="spinner"></div>
  <div id="msg" class="msg"></div>
</div>

<script>
var subscriptionId = "${subscription_id}";
var keyId = "${key_id}";

function openCheckout() {
  var btn = document.getElementById("btn");
  btn.disabled = true;
  btn.textContent = "Opening...";
  document.getElementById("spinner").style.display = "block";

  var options = {
    key: keyId,
    subscription_id: subscriptionId,
    name: "Any Video Downloader",
    description: "Pro Subscription",
    handler: function(response) {
      document.getElementById("msg").className = "msg ok";
      document.getElementById("msg").textContent = "Verifying payment...";

      fetch("/api/verify-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_subscription_id: response.razorpay_subscription_id,
          razorpay_signature: response.razorpay_signature
        })
      })
      .then(function(r) { return r.json(); })
      .then(function(data) {
        document.getElementById("spinner").style.display = "none";
        document.getElementById("btn").style.display = "none";
        document.getElementById("msg").className = "msg ok";
        document.getElementById("msg").innerHTML = "Payment successful! Your plan is now active. You can close this tab.";
      })
      .catch(function() {
        document.getElementById("spinner").style.display = "none";
        document.getElementById("btn").style.display = "none";
        document.getElementById("msg").className = "msg ok";
        document.getElementById("msg").innerHTML = "Payment received! Plan will activate shortly. You can close this tab.";
      });
    },
    modal: {
      ondismiss: function() {
        btn.disabled = false;
        btn.textContent = "Pay Now";
        document.getElementById("spinner").style.display = "none";
      }
    },
    theme: { color: "#3b82f6" }
  };

  var rzp = new Razorpay(options);
  rzp.on("payment.failed", function(response) {
    document.getElementById("spinner").style.display = "none";
    btn.disabled = false;
    btn.textContent = "Try Again";
    document.getElementById("msg").className = "msg err";
    document.getElementById("msg").textContent = response.error.description || "Payment failed. Please try again.";
  });
  rzp.open();
}

// Auto-open on page load
window.onload = function() { openCheckout(); };
</script>
</body></html>`);
}

async function verifyPayment(req, res) {
  if (!razorpay || !supabaseAdmin) {
    return res.status(501).json({ error: "Not configured" });
  }

  const { razorpay_subscription_id } = req.body;
  if (!razorpay_subscription_id) {
    return res.status(400).json({ error: "Missing subscription ID" });
  }

  try {
    // Fetch subscription from Razorpay to verify and get details
    const subscription = await razorpay.subscriptions.fetch(razorpay_subscription_id);
    const userId = subscription.notes?.supabase_user_id;
    const plan = subscription.notes?.plan;

    if (!userId) {
      return res.status(400).json({ error: "No user linked to subscription" });
    }

    if (subscription.status === "active" || subscription.status === "authenticated") {
      await supabaseAdmin
        .from("profiles")
        .update({
          subscription_status: "active",
          subscription_plan: plan || "monthly",
          razorpay_subscription_id: subscription.id,
          updated_at: new Date().toISOString(),
        })
        .eq("id", userId);

      console.log(`[Verify] User ${userId} plan activated: ${plan}`);
      return res.json({ status: "active" });
    }

    res.json({ status: subscription.status });
  } catch (err) {
    console.error("[Verify] Error:", err.message);
    res.status(500).json({ error: "Verification failed" });
  }
}

module.exports = { webhook, createSubscription, checkoutPage, verifyPayment };
