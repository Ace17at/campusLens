const { env } = require('../config/env');
const { logger } = require('../utils/logger');

class MlServiceError extends Error {
  constructor(message, statusCode = 503) {
    super(message);
    this.name = 'MlServiceError';
    this.statusCode = statusCode;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function requestWithRetry(path, optionsFactory, retries = env.ML_MAX_RETRIES) {
  const url = `${env.ML_SERVICE_URL.replace(/\/$/, '')}${path}`;
  let lastError = null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const opts = optionsFactory();
      const res = await fetch(url, {
        ...opts,
        headers: {
          'x-api-key': env.ML_API_KEY,
          ...(opts.headers || {}),
        },
        signal: AbortSignal.timeout(env.ML_TIMEOUT_MS),
      });

      if (res.ok) {
        return await res.json();
      }

      const bodyText = await res.text().catch(() => '');
      const retryable = res.status >= 500 || res.status === 429;
      lastError = new MlServiceError(
        `ML service returned ${res.status}: ${bodyText || res.statusText}`,
        res.status === 503 ? 503 : res.status,
      );

      if (!retryable || attempt === retries) {
        throw lastError;
      }
    } catch (err) {
      if (err instanceof MlServiceError && err.statusCode < 500 && err.statusCode !== 429) {
        throw err;
      }
      lastError = err instanceof MlServiceError ? err : new MlServiceError(err.message, 503);
      if (attempt === retries) {
        logger.warn({ path, err: lastError.message }, 'ML service request exhausted retries');
        throw lastError;
      }
    }

    await sleep(250 * 2 ** attempt);
  }

  throw lastError || new MlServiceError('ML service unavailable', 503);
}

function buildImageForm(buffer, filename = 'item.png', mimetype = 'image/png') {
  const form = new FormData();
  const blob = new Blob([buffer], { type: mimetype });
  form.append('file', blob, filename);
  return form;
}

async function health() {
  return requestWithRetry('/health', () => ({ method: 'GET' }), 0);
}

async function analyzeImage(buffer, filename = 'item.png', mimetype = 'image/png') {
  return requestWithRetry('/analyze/image', () => ({
    method: 'POST',
    body: buildImageForm(buffer, filename, mimetype),
  }));
}

async function embedImage(buffer, filename = 'item.png', mimetype = 'image/png') {
  const res = await requestWithRetry('/embed/image', () => ({
    method: 'POST',
    body: buildImageForm(buffer, filename, mimetype),
  }));
  return res.embedding;
}

async function embedText(text, mode = 'text') {
  return requestWithRetry('/embed/text', () => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, mode }),
  }));
}

async function similarityText(textA, textB) {
  const res = await requestWithRetry('/similarity/text', () => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text_a: textA, text_b: textB }),
  }));
  return res.similarity;
}

module.exports = {
  MlServiceError,
  health,
  analyzeImage,
  embedImage,
  embedText,
  similarityText,
};
