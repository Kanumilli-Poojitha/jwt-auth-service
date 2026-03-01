FROM node:20-alpine

WORKDIR /app

RUN apk add --no-cache curl bash

COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src

EXPOSE 8080

CMD ["npm", "start"]
