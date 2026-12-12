const { sendError } = require('../utils/apiResponse');

const createRateLimiter = ({
  windowMs = 60000,
  maxRequests = 60,
  keyPrefix = 'rl',
  message = 'Too many requests. Please slow down and try again shortly.'
} = {}) => {
  const hits = new Map();

  const cleanup = (now) => {
    for (const [key, entry] of hits.entries()) {
      if (entry.resetAt <= now) {
        hits.delete(key);
      }
    }
  };

  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 1000) {
      cleanup(now);
    }

    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${clientIp}`;
    let entry = hits.get(key);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(maxRequests - entry.count, 0);
    const retryAfterSec = Math.max(Math.ceil((entry.resetAt - now) / 1000), 1);

    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > maxRequests) {
      res.setHeader('Retry-After', String(retryAfterSec));
      return sendError(res, 429, message);
    }

    return next();
  };
};

module.exports = {
  createRateLimiter
};
