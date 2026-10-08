FROM oven/bun:1.3.3
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY src/lib/game ./src/lib/game
COPY multiplayer ./multiplayer
ENV NODE_ENV=production PORT=9090 DATA_DIR=/data
RUN mkdir -p /data && chown bun:bun /data
USER bun
EXPOSE 9090
CMD ["bun", "run", "multiplayer/server.ts"]