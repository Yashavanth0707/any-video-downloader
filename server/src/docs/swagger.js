const swaggerJsdoc = require("swagger-jsdoc");
const swaggerUi = require("swagger-ui-express");

const options = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "Any Video Downloader API",
      version: "1.0.0",
      description:
        "Backend API for the Any Video Downloader browser extension. Supports downloading videos via yt-dlp, proxy downloads, and Razorpay subscription management.",
    },
    servers: [
      {
        url: "http://localhost:3847",
        description: "Local development server",
      },
    ],
    tags: [
      { name: "Health", description: "Server health check" },
      { name: "Video", description: "Video info and yt-dlp downloads" },
      { name: "Proxy", description: "Proxied direct-URL downloads" },
      { name: "Razorpay", description: "Razorpay webhook and subscriptions" },
      { name: "Payment", description: "Payment result pages" },
    ],
  },
  apis: ["./src/routes/*.js"],
};

const spec = swaggerJsdoc(options);

function setup(app) {
  app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(spec));
}

module.exports = { setup, spec };
