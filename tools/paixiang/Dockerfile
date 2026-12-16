# syntax=docker/dockerfile:1

FROM node:20-alpine AS builder
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@10.33.0 --activate

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm run build

FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=7860
ENV HOST=0.0.0.0
ENV DATA_DIR=/app/data

# 兼容 Hugging Face Spaces (uid 1000) 及通用 Docker 非 root 运行
RUN mkdir -p /app/data && chmod 777 /app/data

COPY --from=builder /app/dist/server.mjs ./server.mjs
COPY --from=builder /app/dist/cli.mjs ./cli.mjs
COPY --from=builder /app/dist/client ./client

EXPOSE 7860

CMD ["node", "server.mjs"]
