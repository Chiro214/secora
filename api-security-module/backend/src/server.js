import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import dotenv from 'dotenv';
import apiTestsRouter from './routes/api-tests.js';
import scanRouter from './routes/scan.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4500;

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(morgan('dev'));

// Health check
app.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok', service: 'api-security-module-backend' });
});

// API Routes
app.use('/api/tests', apiTestsRouter);
app.use('/api/scan', scanRouter);

app.listen(PORT, '127.0.0.1', () => {
    console.log(`API Security Testing Module running on port ${PORT}`);
    console.warn('⚠️ AUTH DISABLED on /scan — for local dev only, DO NOT expose this port externally');
});
