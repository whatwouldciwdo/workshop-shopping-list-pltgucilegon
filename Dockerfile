# Stage 1: Build React + Vite + TypeScript frontend
FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json vite.config.ts ./
COPY client ./client
RUN npm run build

# Stage 2: Production Node.js + Express + Socket.IO + PostgreSQL server
FROM node:22-alpine AS runner

WORKDIR /app

RUN apk add --no-cache tzdata
ENV TZ=Asia/Jakarta
ENV NODE_ENV=production
ENV PORT=3000

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY server ./server
COPY --from=builder /app/dist ./dist
COPY client/public/logo.png ./client/public/logo.png

EXPOSE 3000

CMD ["node", "server/index.js"]
