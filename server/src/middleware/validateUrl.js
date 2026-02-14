function validateUrl(req, res, next) {
  const url = req.query.url || req.body.url;
  if (!url) {
    return res.status(400).json({ error: "URL is required" });
  }
  next();
}

module.exports = validateUrl;
