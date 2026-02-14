const { Router } = require("express");
const validateUrl = require("../middleware/validateUrl");
const { getInfo, download } = require("../controllers/video.controller");

const router = Router();

/**
 * @swagger
 * /api/info:
 *   get:
 *     summary: Get video information and available formats
 *     tags: [Video]
 *     parameters:
 *       - in: query
 *         name: url
 *         required: true
 *         schema:
 *           type: string
 *         description: Video URL to fetch info for
 *     responses:
 *       200:
 *         description: Video info with available formats
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 title:
 *                   type: string
 *                 thumbnail:
 *                   type: string
 *                 duration:
 *                   type: number
 *                 uploader:
 *                   type: string
 *                 combined:
 *                   type: array
 *                   items:
 *                     type: object
 *                 videoOnly:
 *                   type: array
 *                   items:
 *                     type: object
 *                 audioOnly:
 *                   type: array
 *                   items:
 *                     type: object
 *       400:
 *         description: URL is required
 *       500:
 *         description: yt-dlp error
 */
router.get("/info", validateUrl, getInfo);

/**
 * @swagger
 * /api/download:
 *   get:
 *     summary: Download a video via yt-dlp
 *     tags: [Video]
 *     parameters:
 *       - in: query
 *         name: url
 *         required: true
 *         schema:
 *           type: string
 *         description: Video URL to download
 *       - in: query
 *         name: format
 *         schema:
 *           type: string
 *           default: best
 *         description: yt-dlp format ID (e.g. "best", "137+140")
 *       - in: query
 *         name: title
 *         schema:
 *           type: string
 *         description: Desired filename (sanitized automatically)
 *     responses:
 *       200:
 *         description: File download stream
 *         content:
 *           application/octet-stream:
 *             schema:
 *               type: string
 *               format: binary
 *       400:
 *         description: URL is required
 *       500:
 *         description: Download failed
 */
router.get("/download", download);

module.exports = router;
