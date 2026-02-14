const razorpay = require("../config/razorpay");
const supabaseAdmin = require("../config/supabase");

async function handleWebhookEvent(event) {
  const eventType = event.event;
  const payload = event.payload;

  switch (eventType) {
    case "subscription.activated": {
      const subscription = payload.subscription.entity;
      const userId = subscription.notes?.supabase_user_id;
      const plan = subscription.notes?.plan;

      if (userId) {
        await supabaseAdmin
          .from("profiles")
          .update({
            subscription_status: "active",
            subscription_plan: plan || "monthly",
            razorpay_subscription_id: subscription.id,
            updated_at: new Date().toISOString(),
          })
          .eq("id", userId);
        console.log(`[Webhook] User ${userId} subscribed to ${plan}`);
      }
      break;
    }

    case "subscription.charged": {
      const subscription = payload.subscription.entity;
      const userId = subscription.notes?.supabase_user_id;

      if (userId) {
        await supabaseAdmin
          .from("profiles")
          .update({
            subscription_status: "active",
            updated_at: new Date().toISOString(),
          })
          .eq("id", userId);
      }
      break;
    }

    case "subscription.pending":
    case "subscription.halted": {
      const subscription = payload.subscription.entity;
      const customerId = subscription.customer_id;

      const { data: prof } = await supabaseAdmin
        .from("profiles")
        .select("id")
        .eq("razorpay_customer_id", customerId)
        .single();

      if (prof) {
        await supabaseAdmin
          .from("profiles")
          .update({
            subscription_status: eventType === "subscription.halted" ? "past_due" : "pending",
            updated_at: new Date().toISOString(),
          })
          .eq("id", prof.id);
        console.log(`[Webhook] User ${prof.id} payment ${eventType}`);
      }
      break;
    }

    case "subscription.cancelled":
    case "subscription.completed": {
      const subscription = payload.subscription.entity;
      const customerId = subscription.customer_id;

      const { data: prof } = await supabaseAdmin
        .from("profiles")
        .select("id")
        .eq("razorpay_customer_id", customerId)
        .single();

      if (prof) {
        await supabaseAdmin
          .from("profiles")
          .update({
            subscription_status: "free",
            subscription_plan: null,
            razorpay_subscription_id: null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", prof.id);
        console.log(`[Webhook] User ${prof.id} subscription ended`);
      }
      break;
    }
  }
}

async function createSubscription(userId, email, plan, port) {
  const planIds = {
    monthly: process.env.RAZORPAY_MONTHLY_PLAN_ID,
    annual: process.env.RAZORPAY_ANNUAL_PLAN_ID,
  };
  const planId = planIds[plan];
  if (!planId) {
    const err = new Error("Invalid plan");
    err.status = 400;
    throw err;
  }

  // Find or create Razorpay customer
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("razorpay_customer_id")
    .eq("id", userId)
    .single();

  let customerId = profile?.razorpay_customer_id;

  if (!customerId) {
    const customer = await razorpay.customers.create({
      name: email.split("@")[0],
      email,
      notes: { supabase_user_id: userId },
    });
    customerId = customer.id;
    await supabaseAdmin
      .from("profiles")
      .update({ razorpay_customer_id: customerId })
      .eq("id", userId);
  }

  // Create Razorpay subscription
  const subscription = await razorpay.subscriptions.create({
    plan_id: planId,
    customer_id: customerId,
    total_count: plan === "monthly" ? 120 : 10,
    notes: {
      supabase_user_id: userId,
      plan,
    },
    callback_url: `http://localhost:${port}/payment-success`,
    callback_method: "get",
  });

  return subscription.short_url;
}

module.exports = { handleWebhookEvent, createSubscription };
