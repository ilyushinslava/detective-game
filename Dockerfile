FROM node:24.14.1-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# Both standalone stores require node:sqlite, unavailable in Node 20.
FROM node:24.14.1-slim
WORKDIR /home/node/app
COPY --from=dependencies /app/node_modules ./node_modules
COPY package.json server-*.mjs ./
COPY server/ ./server/
COPY src/ ./src/
RUN mkdir .match-data && chown node:node .match-data
USER node
ENV PORT=7860
EXPOSE 7860
CMD ["node", "server-standalone.mjs"]
