const { Router } = require("express");
const { prepareDownload, fetchProxy } = require("../controllers/proxy.controller");

const router = Router();

/**
 * @swagger
 * /api/prepare-download:
 *   post:
 *     summary: Prepare a proxied download (returns a one-time token)
 *     tags: [Proxy]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - url
 *             properties:
 *               url:
 *                 type: string
 *                 description: Direct media URL to proxy
 *               cookies:
 *                 type: string
 *                 description: Optional cookies for authenticated downloads
 *               filename:
 *                 type: string
 *                 description: Desired filename
 *                 default: video.mp4
 *     responses:
 *       200:
 *         description: One-time download token
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 token:
 *                   type: string
 *       400:
 *         description: URL is required
 */
router.post("/prepare-download", prepareDownload);

/**
 * @swagger
 * /api/fetch/{token}:
 *   get:
 *     summary: Fetch proxied download using a one-time token
 *     tags: [Proxy]
 *     parameters:
 *       - in: path
 *         name: token
 *         required: true
 *         schema:
 *           type: string
 *         description: One-time download token from prepare-download
 *     responses:
 *       200:
 *         description: Proxied file stream
 *         content:
 *           application/octet-stream:
 *             schema:
 *               type: string
 *               format: binary
 *       404:
 *         description: Token expired or invalid
 *       502:
 *         description: Upstream error
 */
router.get("/fetch/:token", fetchProxy);

module.exports = router;
