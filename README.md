# Secure JWT Authentication Service (RS256)

This project is a secure, stateless authentication API built with Node.js, Express, PostgreSQL, and JWT signed with RSA (`RS256`).

## Features

- User registration with bcrypt password hashing (`saltRounds=10`)
- Login with access token (15 minutes) + refresh token (7 days)
- Refresh access tokens using server-stored refresh tokens
- Logout by revoking refresh tokens
- Protected profile endpoint with JWT authentication middleware
- Public token verification endpoint
- Login brute-force protection with rate limiting (5 failed attempts/min/IP)
- Docker + Docker Compose with service health checks
- Automatic database schema initialization on app startup

## Project Structure

```
jwt-auth-service/
├── src/
│   ├── server.js
│   ├── db.js
│   ├── authRoutes.js
│   ├── middleware.js
├── keys/
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── .gitignore
├── generate-keys.sh
├── test-auth-flow.sh
├── package.json
├── README.md
```

## Prerequisites

- Docker and Docker Compose
- Bash (for scripts)
- `curl` and `jq` (for test script)

## Setup

1. Copy environment variables:

	```bash
	cp .env.example .env
	```

2. Generate RSA keys:

	```bash
	chmod +x generate-keys.sh
	./generate-keys.sh
	```

3. Start services:

	```bash
	docker-compose up --build
	```

4. Verify health:

	```bash
	curl http://localhost:8080/health
	```

## Run Auth Flow Test

With the app running:

```bash
chmod +x test-auth-flow.sh
./test-auth-flow.sh
```

The script will:

1. Register a unique user
2. Login and capture tokens
3. Call `/api/profile` with access token
4. Refresh access token
5. Call `/api/profile` with new access token
6. Logout and revoke refresh token

## API Endpoints

- `POST /auth/register`
- `POST /auth/login`
- `POST /auth/refresh`
- `POST /auth/logout`
- `GET /api/profile` (Bearer token required)
- `GET /api/verify-token?token=<access_token>`
- `GET /health`

## Security Notes

- RSA private/public key paths are loaded from environment variables.
- Keys are not committed to Git (`keys/` ignored in `.gitignore`).
- Access tokens are verified using the RSA public key.
- Refresh tokens are random, server-stored, and revocable.

## Example `.env`

Use `.env.example` as the template.

```env
API_PORT=8080
DB_USER=postgres
DB_PASSWORD=postgres
DB_NAME=jwt_auth
DATABASE_URL=postgresql://postgres:postgres@db:5432/jwt_auth
JWT_PRIVATE_KEY_PATH=/app/keys/private.pem
JWT_PUBLIC_KEY_PATH=/app/keys/public.pem
JWT_ISSUER=jwt-auth-service
```


live demo:
https://drive.google.com/file/d/150lWW4Mn0vedlnJFhbiwmJAbCVfeLt8R/view?usp=sharing

demo video explanation:
https://drive.google.com/file/d/1RtTedOhFbZOdROy4L1Sl6K7OyfEjo93e/view?usp=sharing
