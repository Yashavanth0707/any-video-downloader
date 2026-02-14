const proxyService = require("../services/proxy.service");

function prepareDownload(req, res, next) {
  const { url, cookies, filename } = req.body;
  if (!url) return res.status(400).json({ error: "URL is required" });

  const token = proxyService.prepareDownload(url, cookies, filename);
  res.json({ token });
}

function fetchProxy(req, res, next) {
  proxyService.proxyFetch(req.params.token, req, res);
}

module.exports = { prepareDownload, fetchProxy };
