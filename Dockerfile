# TripDesk — one container: builds the React app + API, serves both on port 4000.
FROM node:22-bookworm-slim

# Build tools in case better-sqlite3 has no prebuilt binary for this platform.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install dependencies first (better layer caching).
COPY package*.json ./
COPY server/package*.json server/
COPY client/package*.json client/
RUN npm install && npm install --prefix server && npm install --prefix client

# Copy source and build client + server.
COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=4000
EXPOSE 4000

# Database is created and seeded automatically on first start.
CMD ["npm", "start"]
