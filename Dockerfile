# Imagem do ClivDesk: a API e as telas no mesmo servidor (servidor/main.js serve web/dist).
#   docker build -t clivdesk .
#   docker run --env-file <arquivo com as variáveis> -p 3000:3000 clivdesk
# Nenhum segredo entra na imagem: as variáveis vêm da hospedagem (docs/deploy.md).

FROM node:24-alpine AS telas
WORKDIR /app
COPY web/package.json web/package-lock.json web/
RUN npm ci --prefix web
COPY compartilhado compartilhado
COPY web web
RUN npm --prefix web run build

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY compartilhado compartilhado
COPY servidor servidor
COPY --from=telas /app/web/dist web/dist
USER node
EXPOSE 3000
CMD ["node", "servidor/main.js"]
