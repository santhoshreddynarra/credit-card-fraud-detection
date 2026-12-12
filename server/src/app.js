const express = require('express');
const cors = require('cors');
const env = require('./config/env');
const apiRoutes = require('./routes');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');
const securityHeaders = require('./middleware/securityHeaders');

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(securityHeaders);

const corsOptions = {
  origin: (origin, callback) => {
    if (!origin || env.isOriginAllowed(origin, env.allowedOrigins)) {
      return callback(null, true);
    }
    console.warn(`[CORS] Rejected origin: ${origin}`);
    const err = new Error(`Origin ${origin} is not allowed by CORS`);
    err.statusCode = 403;
    return callback(err);
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Submission-Id', 'X-Request-Id'],
  optionsSuccessStatus: 204,
  credentials: false
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

app.use(express.json({ limit: '6mb' }));

app.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    service: 'fraudshield-backend',
    version: '1.0.0',
    healthEndpoint: '/api/health'
  });
});

app.use('/api', apiRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
