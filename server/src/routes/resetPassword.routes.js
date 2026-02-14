const { Router } = require("express");
const { resetPasswordPage } = require("../controllers/resetPassword.controller");

const router = Router();

/**
 * @swagger
 * /reset-password:
 *   get:
 *     summary: Password reset page
 *     tags: [Auth]
 *     description: Displayed when user clicks the password reset link from email
 *     responses:
 *       200:
 *         description: HTML page with password reset form
 *         content:
 *           text/html:
 *             schema:
 *               type: string
 */
router.get("/reset-password", resetPasswordPage);

module.exports = router;
