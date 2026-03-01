require('dotenv').config();

const fs = require('fs');
const express = require('express');
const { router } = require('./authRoutes');
const { initSchema, query } = require('./db');

const requiredEnv = [
	'API_PORT',
	'DATABASE_URL',
	'JWT_PRIVATE_KEY_PATH',
	'JWT_PUBLIC_KEY_PATH',
];

const missingEnv = requiredEnv.filter((name) => !process.env[name]);
if (missingEnv.length > 0) {
	throw new Error(`Missing required environment variables: ${missingEnv.join(', ')}`);
}

if (!fs.existsSync(process.env.JWT_PRIVATE_KEY_PATH)) {
	throw new Error(`Private key not found at ${process.env.JWT_PRIVATE_KEY_PATH}`);
}

if (!fs.existsSync(process.env.JWT_PUBLIC_KEY_PATH)) {
	throw new Error(`Public key not found at ${process.env.JWT_PUBLIC_KEY_PATH}`);
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json());

app.get('/health', async (req, res) => {
	try {
		await query('SELECT 1;');
		res.status(200).json({ status: 'ok' });
	} catch (error) {
		res.status(503).json({ status: 'degraded', error: 'database_unavailable' });
	}
});

app.use(router);

app.use((req, res) => {
	res.status(404).json({
		error: 'not_found',
		message: 'Route not found.',
	});
});

app.use((err, req, res, next) => {
	console.error(err);
	const statusCode = err.statusCode || 500;
	res.status(statusCode).json({
		error: statusCode === 500 ? 'internal_server_error' : 'request_error',
		message: statusCode === 500 ? 'An unexpected error occurred.' : err.message,
	});
});

const start = async () => {
	await initSchema();
	const port = Number(process.env.API_PORT);
	app.listen(port, () => {
		console.log(`Server running on port ${port}`);
	});
};

start().catch((error) => {
	console.error('Failed to start server:', error);
	process.exit(1);
});
