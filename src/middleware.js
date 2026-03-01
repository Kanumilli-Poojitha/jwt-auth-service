const fs = require('fs');
const jwt = require('jsonwebtoken');

let cachedPublicKey;

const getPublicKey = () => {
	if (!cachedPublicKey) {
		const keyPath = process.env.JWT_PUBLIC_KEY_PATH;
		cachedPublicKey = fs.readFileSync(keyPath, 'utf8');
	}
	return cachedPublicKey;
};

const authMiddleware = (req, res, next) => {
	const authHeader = req.headers.authorization;

	if (!authHeader || !authHeader.startsWith('Bearer ')) {
		return res.status(401).json({
			error: 'missing_token',
			message: 'Authorization token is required.',
		});
	}

	const token = authHeader.slice('Bearer '.length).trim();

	try {
		const payload = jwt.verify(token, getPublicKey(), { algorithms: ['RS256'] });
		req.user = payload;
		return next();
	} catch (error) {
		if (error.name === 'TokenExpiredError') {
			return res.status(401).json({
				error: 'token_expired',
				message: 'Access token has expired.',
			});
		}

		return res.status(401).json({
			error: 'invalid_token',
			message: 'Access token is invalid.',
		});
	}
};

module.exports = {
	authMiddleware,
	getPublicKey,
};
