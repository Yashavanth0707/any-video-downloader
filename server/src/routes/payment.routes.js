const { Router } = require("express");
const { paymentSuccess, paymentCancel } = require("../controllers/payment.controller");

const router = Router();

/**
 * @swagger
 * /payment-success:
 *   get:
 *     summary: Payment success page
 *     tags: [Payment]
 *     description: Displayed after a successful Stripe Checkout
 *     responses:
 *       200:
 *         description: HTML success page
 *         content:
 *           text/html:
 *             schema:
 *               type: string
 */
router.get("/payment-success", paymentSuccess);

/**
 * @swagger
 * /payment-cancel:
 *   get:
 *     summary: Payment canceled page
 *     tags: [Payment]
 *     description: Displayed when user cancels Stripe Checkout
 *     responses:
 *       200:
 *         description: HTML cancel page
 *         content:
 *           text/html:
 *             schema:
 *               type: string
 */
router.get("/payment-cancel", paymentCancel);

module.exports = router;
