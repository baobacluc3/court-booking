# Stage 1: compile TypeScript. Needs the dev dependencies.
FROM node:26-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY nest-cli.json tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# Stage 2: production dependencies only.
FROM node:26-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Stage 3: what actually runs. No source, no dev dependencies.
FROM node:26-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
# "node" comes with the image. The files stay owned by root: the app cannot change them.
USER node
# Not "npm run": node itself must receive SIGTERM to close connections cleanly.
CMD ["node", "dist/main.js"]
