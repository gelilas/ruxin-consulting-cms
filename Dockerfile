FROM node:22-bookworm-slim

WORKDIR /app

# Prisma's schema and query engines link against libssl. node:*-slim ships
# without it, so Prisma misdetects the OpenSSL version, falls back to the
# openssl-1.1.x engine and `prisma db push` fails with "Schema engine error".
RUN apt-get update -y \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm ci

COPY prisma ./prisma
RUN npx prisma generate

COPY . .

ENV NODE_ENV=production
ENV API_PORT=4001

EXPOSE 4001

CMD ["npx", "tsx", "server/index.ts"]
