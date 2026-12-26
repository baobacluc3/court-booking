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

# Stage 3: build the web app. It has its own dependencies.
FROM node:26-slim AS web
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
# Optional: puts one-click demo logins on the login page. Not a secret, it ends up
# in the JavaScript that every visitor gets.
ARG VITE_DEMO_PASSWORD
COPY web ./
RUN npm run build

# Stage 4: what actually runs. No source, no dev dependencies.
FROM node:26-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=web /app/web/dist ./web/dist
COPY package.json ./
# "node" comes with the image. The files stay owned by root: the app cannot change them.
USER node
# Not "npm run": node itself must receive SIGTERM to close connections cleanly.
CMD ["node", "dist/main.js"]
