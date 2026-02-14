function errorHandler(err, _req, res, _next) {
  console.error("[Error]", err.message || err);
  if (!res.headersSent) {
    res.status(err.status || 500).json({
      error: err.message || "Internal server error",
    });
  }
}

module.exports = errorHandler;
