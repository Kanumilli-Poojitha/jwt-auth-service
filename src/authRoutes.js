const crypto = require('crypto');
const fs = require('fs');
const express = require('express');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');

const { query } = require('./db');
const { authMiddleware, getPublicKey } = require('./middleware');

const router = express.Router();

const ACCESS_TOKEN_TTL_SECONDS = 900;
const REFRESH_TOKEN_TTL_DAYS = 7;
const ISSUER = process.env.JWT_ISSUER || 'jwt-auth-service';

let cachedPrivateKey;
const getPrivateKey = () => {
	if (!cachedPrivateKey) {
		cachedPrivateKey = fs.readFileSync(process.env.JWT_PRIVATE_KEY_PATH, 'utf8');
	}
	return cachedPrivateKey;
};

const generateAccessToken = (username, roles = ['user']) =>
	jwt.sign({ roles }, getPrivateKey(), {
		algorithm: 'RS256',
		issuer: ISSUER,
		subject: username,
		expiresIn: ACCESS_TOKEN_TTL_SECONDS,
	});

const generateRefreshToken = () => crypto.randomBytes(64).toString('hex');

const passwordPolicy = /^(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

const loginLimiter = rateLimit({
	windowMs: 60 * 1000,
	max: 5,
	skipSuccessfulRequests: true,
	standardHeaders: false,
	legacyHeaders: true,
	handler: (req, res) => {
		return res.status(429).json({
			error: 'too_many_requests',
			message: 'Too many failed login attempts. Please try again later.',
		});
	},
});

router.post('/auth/register', async (req, res, next) => {
	try {
		const { username, email, password } = req.body || {};

		if (!username || !email || !password) {
			return res.status(400).json({
				error: 'invalid_input',
				message: 'username, email, and password are required.',
			});
		}

		if (!passwordPolicy.test(password)) {
			return res.status(400).json({
				error: 'invalid_password',
				message:
					'Password must be at least 8 characters and include one number and one special character.',
			});
		}

		const passwordHash = await bcrypt.hash(password, 10);

		const result = await query(
			`
			INSERT INTO users (username, email, password_hash)
			VALUES ($1, $2, $3)
			RETURNING id, username;
			`,
			[username, email, passwordHash]
		);

		return res.status(201).json({
			id: result.rows[0].id,
			username: result.rows[0].username,
			message: 'User registered successfully',
		});
	} catch (error) {
		if (error.code === '23505') {
			return res.status(409).json({
				error: 'conflict',
				message: 'Username or email already exists.',
			});
		}
		return next(error);
	}
});

router.post('/auth/login', loginLimiter, async (req, res, next) => {
	try {
		const { username, password } = req.body || {};

		if (!username || !password) {
			return res.status(401).json({
				error: 'invalid_credentials',
				message: 'Invalid username or password.',
			});
		}

		const userResult = await query(
			'SELECT id, username, password_hash FROM users WHERE username = $1;',
			[username]
		);

		if (userResult.rowCount === 0) {
			return res.status(401).json({
				error: 'invalid_credentials',
				message: 'Invalid username or password.',
			});
		}

		const user = userResult.rows[0];
		const passwordOk = await bcrypt.compare(password, user.password_hash);

		if (!passwordOk) {
			return res.status(401).json({
				error: 'invalid_credentials',
				message: 'Invalid username or password.',
			});
		}

		const accessToken = generateAccessToken(user.username, ['user']);
		const refreshToken = generateRefreshToken();

		await query(
			`
			INSERT INTO refresh_tokens (user_id, token, expires_at)
			VALUES ($1, $2, NOW() + INTERVAL '7 days');
			`,
			[user.id, refreshToken]
		);

		return res.status(200).json({
			token_type: 'Bearer',
			access_token: accessToken,
			expires_in: ACCESS_TOKEN_TTL_SECONDS,
			refresh_token: refreshToken,
		});
	} catch (error) {
		return next(error);
	}
});

router.post('/auth/refresh', async (req, res, next) => {
	try {
		const { refresh_token: refreshToken } = req.body || {};

		if (!refreshToken) {
			return res.status(401).json({
				error: 'invalid_refresh_token',
				message: 'Refresh token is invalid, expired, or revoked.',
			});
		}

		const tokenResult = await query(
			`
			SELECT rt.id, rt.user_id, rt.expires_at, u.username
			FROM refresh_tokens rt
			JOIN users u ON u.id = rt.user_id
			WHERE rt.token = $1;
			`,
			[refreshToken]
		);

		if (tokenResult.rowCount === 0) {
			return res.status(401).json({
				error: 'invalid_refresh_token',
				message: 'Refresh token is invalid, expired, or revoked.',
			});
		}

		const tokenRow = tokenResult.rows[0];
		const isExpired = new Date(tokenRow.expires_at).getTime() <= Date.now();

		if (isExpired) {
			await query('DELETE FROM refresh_tokens WHERE id = $1;', [tokenRow.id]);
			return res.status(401).json({
				error: 'invalid_refresh_token',
				message: 'Refresh token is invalid, expired, or revoked.',
			});
		}

		const accessToken = generateAccessToken(tokenRow.username, ['user']);

		return res.status(200).json({
			token_type: 'Bearer',
			access_token: accessToken,
			expires_in: ACCESS_TOKEN_TTL_SECONDS,
		});
	} catch (error) {
		return next(error);
	}
});

router.post('/auth/logout', async (req, res, next) => {
	try {
		const { refresh_token: refreshToken } = req.body || {};

		if (!refreshToken) {
			return res.status(401).json({
				error: 'invalid_refresh_token',
				message: 'Refresh token is invalid, expired, or revoked.',
			});
		}

		await query('DELETE FROM refresh_tokens WHERE token = $1;', [refreshToken]);
		return res.status(204).send();
	} catch (error) {
		return next(error);
	}
});

router.get('/api/profile', authMiddleware, async (req, res, next) => {
	try {
		const username = req.user.sub;
		const result = await query(
			'SELECT id, username, email FROM users WHERE username = $1;',
			[username]
		);

		if (result.rowCount === 0) {
			return res.status(401).json({
				error: 'invalid_token',
				message: 'Access token is invalid.',
			});
		}

		const user = result.rows[0];
		return res.status(200).json({
			id: user.id,
			username: user.username,
			email: user.email,
			roles: req.user.roles || ['user'],
		});
	} catch (error) {
		return next(error);
	}
});

router.get('/api/verify-token', (req, res) => {
	const token = req.query.token;

	if (!token || typeof token !== 'string') {
		return res.status(200).json({
			valid: false,
			reason: 'Token is missing.',
		});
	}

	try {
		const claims = jwt.verify(token, getPublicKey(), { algorithms: ['RS256'] });
		return res.status(200).json({
			valid: true,
			claims: {
				iss: claims.iss,
				sub: claims.sub,
				exp: claims.exp,
				roles: claims.roles,
			},
		});
	} catch (error) {
		const reason =
			error.name === 'TokenExpiredError' ? 'Token has expired' : 'Token is invalid';
		return res.status(200).json({ valid: false, reason });
	}
});

module.exports = {
	router,
	ACCESS_TOKEN_TTL_SECONDS,
	REFRESH_TOKEN_TTL_DAYS,
};
