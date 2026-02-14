const { Router } = require("express");
const { healthCheck } = require("../controllers/health.controller");

const router = Router();

/**
 * @swagger
 * /api/health:
 *   get:
 *     summary: Health check
 *     tags: [Health]
 *     responses:
 *       200:
 *         description: Server and yt-dlp are running
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: ok
 *                 ytdlp:
 *                   type: string
 *                   example: "2024.01.01"
 *       500:
 *         description: yt-dlp not found
 */
router.get("/health", healthCheck);

module.exports = router;
