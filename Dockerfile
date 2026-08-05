FROM node:18-alpine

WORKDIR /app

# Dependencies pehle copy karo — layer caching ke liye
COPY package*.json ./
RUN npm install --production

# Source code copy karo
COPY src/ ./src/

EXPOSE 3000

CMD ["node", "src/server.js"]