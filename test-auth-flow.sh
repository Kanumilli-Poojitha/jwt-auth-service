#!/usr/bin/env bash

set -euo pipefail

API_BASE_URL="${API_BASE_URL:-http://localhost:8080}"
RANDOM_SUFFIX="$(date +%s)"
USERNAME="user_${RANDOM_SUFFIX}"
EMAIL="${USERNAME}@example.com"
PASSWORD='P@ssw0rd!1'

require_cmd() {
	if ! command -v "$1" >/dev/null 2>&1; then
		echo "❌ Required command not found: $1"
		exit 1
	fi
}

require_cmd curl
require_cmd jq

echo "➡️  Starting auth flow against ${API_BASE_URL}"
echo "➡️  Test user: ${USERNAME}"

echo "\n1) Register user"
register_response="$(curl -sS -X POST "${API_BASE_URL}/auth/register" \
	-H "Content-Type: application/json" \
	-d "{\"username\":\"${USERNAME}\",\"email\":\"${EMAIL}\",\"password\":\"${PASSWORD}\"}")"
echo "$register_response" | jq .

echo "\n2) Login"
login_response="$(curl -sS -X POST "${API_BASE_URL}/auth/login" \
	-H "Content-Type: application/json" \
	-d "{\"username\":\"${USERNAME}\",\"password\":\"${PASSWORD}\"}")"
echo "$login_response" | jq .

access_token="$(echo "$login_response" | jq -r '.access_token')"
refresh_token="$(echo "$login_response" | jq -r '.refresh_token')"

if [[ -z "$access_token" || "$access_token" == "null" ]]; then
	echo "❌ Failed to obtain access token"
	exit 1
fi

if [[ -z "$refresh_token" || "$refresh_token" == "null" ]]; then
	echo "❌ Failed to obtain refresh token"
	exit 1
fi

echo "\n3) Access protected profile with access token"
profile_response_1="$(curl -sS -X GET "${API_BASE_URL}/api/profile" \
	-H "Authorization: Bearer ${access_token}")"
echo "$profile_response_1" | jq .

echo "\n4) Refresh access token"
refresh_response="$(curl -sS -X POST "${API_BASE_URL}/auth/refresh" \
	-H "Content-Type: application/json" \
	-d "{\"refresh_token\":\"${refresh_token}\"}")"
echo "$refresh_response" | jq .

new_access_token="$(echo "$refresh_response" | jq -r '.access_token')"
if [[ -z "$new_access_token" || "$new_access_token" == "null" ]]; then
	echo "❌ Failed to obtain refreshed access token"
	exit 1
fi

echo "\n5) Access protected profile with refreshed token"
profile_response_2="$(curl -sS -X GET "${API_BASE_URL}/api/profile" \
	-H "Authorization: Bearer ${new_access_token}")"
echo "$profile_response_2" | jq .

echo "\n6) Logout with refresh token"
logout_status="$(curl -sS -o /dev/null -w "%{http_code}" -X POST "${API_BASE_URL}/auth/logout" \
	-H "Content-Type: application/json" \
	-d "{\"refresh_token\":\"${refresh_token}\"}")"

if [[ "$logout_status" != "204" ]]; then
	echo "❌ Logout failed with status: ${logout_status}"
	exit 1
fi

echo "✅ Logout successful (204)"
echo "✅ Full authentication flow completed successfully"
