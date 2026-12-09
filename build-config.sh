#!/bin/sh
# Vercel build step: writes config.js from the API_BASE_URL env var.
set -e
if [ -n "$API_BASE_URL" ]; then
  echo "window.APP_CONFIG = { API_BASE_URL: '${API_BASE_URL%/}' };" > config.js
  echo "config.js -> $API_BASE_URL"
else
  echo "API_BASE_URL not set, keeping committed config.js"
fi
