FROM node:22-alpine AS build
RUN corepack enable && corepack prepare pnpm@8.15.9 --activate
WORKDIR /app
COPY . .
RUN pnpm install --no-frozen-lockfile

FROM node:22-alpine
RUN corepack enable && corepack prepare pnpm@8.15.9 --activate
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app .
EXPOSE 3000
CMD ["pnpm", "--filter", "@cipherlog/api", "start"]
