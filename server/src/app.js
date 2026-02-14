const express = require("express");
const cors = require("cors");
const routes = require("./routes");
const errorHandler = require("./middleware/errorHandler");
const swagger = require("./docs/swagger");

const app = express();

// CORS
app.use(cors());

// JSON body parsing — skip for /api/webhook (needs raw body for Stripe signature)
app.use((req, res, next) => {
  if (req.originalUrl === "/api/webhook") return next();
  express.json()(req, res, next);
});

// All routes
app.use(routes);

// Swagger API docs at /api/docs
swagger.setup(app);

// Global error handler
app.use(errorHandler);

module.exports = app;
