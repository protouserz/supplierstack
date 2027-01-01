# Shopify CLI and app tooling expect a modern Node 22 runtime.
FROM node:22-alpine
RUN apk add --no-cache openssl

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .

# Prisma generate needs a syntactically valid URL at build time; the runtime
# DATABASE_URL is injected by Coolify. Never bake a real credential into an image.
RUN DATABASE_URL="postgresql://prisma:prisma@127.0.0.1:5432/prisma" \
  npx prisma generate && npm run build && npm prune --omit=dev

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1

CMD ["npm", "run", "docker-start"]
