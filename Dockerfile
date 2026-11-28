# ---- build the Svelte frontend ----
FROM node:26-alpine AS web
WORKDIR /app/web
COPY web/package*.json ./
RUN npm ci
COPY copy /app/copy
COPY web ./
RUN npm run build

# ---- runtime: Node runs the TypeScript server directly (no compile step) ----
FROM node:26-alpine
WORKDIR /app
ENV NODE_ENV=production DATABASE_PATH=/data/wishlist.db PORT=3000 COPY_OVERRIDES=/config/copy.json PROVIDERS_CONFIG=/config/providers.json
COPY package*.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY copy ./copy
COPY --from=web /app/web/dist ./web/dist
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
CMD ["node", "server/server.ts"]
