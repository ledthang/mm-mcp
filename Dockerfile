FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src
COPY --chown=node:node scripts ./scripts
RUN mkdir -p /data && chown node:node /data && chmod 700 /data
USER node
ENV MM_AUTH_FILE=/data/auth.json MCP_HOST=0.0.0.0 MCP_PORT=3000
EXPOSE 3000
CMD ["node", "src/http.mjs"]
