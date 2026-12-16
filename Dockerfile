FROM node:24.14.1-slim AS dependencies
WORKDIR /app
# Keep the client toolchain and its platform-specific lock entries out of npm resolution.
COPY package.json project.json
RUN node -e "const { dependencies } = require('./project.json'); \
    const names = ['ws', 'jiti', '@supabase/supabase-js']; \
    console.log(JSON.stringify({ dependencies: Object.fromEntries(names.map(name => [name, dependencies[name]])) }))" > /tmp/package.json && mv /tmp/package.json package.json \
    && npm install --omit=dev --no-audit --no-fund

# Both standalone stores require node:sqlite, unavailable in Node 20.
FROM node:24.14.1-slim
WORKDIR /home/node/app
COPY --from=dependencies /app/node_modules ./node_modules
COPY package.json server-*.mjs ./
COPY src/server/ ./src/server/
COPY src/constants/ ./src/constants/
COPY src/types/ ./src/types/
COPY src/data/achievements.ts ./src/data/
COPY src/utils/achievementEngine.ts src/utils/matchRewards.ts ./src/utils/
COPY src/utils/gameLogic.ts src/utils/gameReducer.ts src/utils/duelLogic.ts src/utils/guestManager.ts src/utils/nameFilter.ts src/utils/morse.ts ./src/utils/
RUN mkdir .match-data && chown node:node .match-data
USER node
ENV PORT=7860
EXPOSE 7860
CMD ["node", "server-standalone.mjs"]
