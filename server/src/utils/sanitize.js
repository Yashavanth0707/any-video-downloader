function sanitizeFilename(name) {
  return (name || "video").replace(/[^a-zA-Z0-9_\- ]/g, "_");
}

module.exports = { sanitizeFilename };
