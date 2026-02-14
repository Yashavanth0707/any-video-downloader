const { Router } = require("express");

const healthRoutes = require("./health.routes");
const videoRoutes = require("./video.routes");
const proxyRoutes = require("./proxy.routes");
const razorpayRoutes = require("./razorpay.routes");
const paymentRoutes = require("./payment.routes");
const resetPasswordRoutes = require("./resetPassword.routes");

const router = Router();

// API routes (prefixed with /api in route files)
router.use("/api", healthRoutes);
router.use("/api", videoRoutes);
router.use("/api", proxyRoutes);
router.use("/api", razorpayRoutes);

// Payment & auth pages (no /api prefix)
router.use(paymentRoutes);
router.use(resetPasswordRoutes);

module.exports = router;
