const { Router } = require("express");
const express = require("express");
const { webhook, createSubscription, checkoutPage, verifyPayment } = require("../controllers/razorpay.controller");

const router = Router();

/**
 * @swagger
 * /api/webhook:
 *   post:
 *     summary: Razorpay webhook endpoint
 *     tags: [Razorpay]
 *     description: Handles Razorpay subscription events (subscription.activated, subscription.charged, subscription.halted, subscription.cancelled). Requires raw body.
 *     responses:
 *       200:
 *         description: Event acknowledged
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 received:
 *                   type: boolean
 *       400:
 *         description: Signature verification failed
 *       501:
 *         description: Razorpay/Supabase not configured
 */
router.post("/webhook", express.raw({ type: "application/json" }), webhook);

/**
 * @swagger
 * /api/create-subscription:
 *   post:
 *     summary: Create a Razorpay Subscription
 *     tags: [Razorpay]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - userId
 *               - plan
 *             properties:
 *               userId:
 *                 type: string
 *                 description: Supabase user ID
 *               email:
 *                 type: string
 *                 description: User email
 *               plan:
 *                 type: string
 *                 enum: [monthly, annual]
 *                 description: Subscription plan
 *     responses:
 *       200:
 *         description: Subscription URL
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 url:
 *                   type: string
 *       400:
 *         description: Missing userId/plan or invalid plan
 *       501:
 *         description: Razorpay/Supabase not configured
 */
router.post("/create-subscription", createSubscription);
router.get("/checkout", checkoutPage);
router.post("/verify-payment", verifyPayment);

module.exports = router;
