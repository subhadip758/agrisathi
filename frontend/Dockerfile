# Build stage
FROM node:18-alpine AS builder

# Set working directory
WORKDIR /usr/src/app

# Copy package files
COPY package*.json ./

# Install dependencies (use npm install if npm ci fails due to lockfile mismatch)
RUN npm install --legacy-peer-deps

# Copy application code
COPY . .

# Build application (CI=false prevents treating warnings as errors)
ENV CI=false
RUN npm run build

# Production stage - Nginx serves the built React app
FROM nginx:alpine

# Install gettext for envsubst
RUN apk add --no-cache gettext

# Copy built files from builder
COPY --from=builder /usr/src/app/build /usr/share/nginx/html

# Copy nginx configuration as a TEMPLATE (will be processed by envsubst at startup)
COPY nginx.conf /etc/nginx/templates/default.conf.template

# Expose port 80
EXPOSE 80

# Health check
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD wget --quiet --tries=1 --spider http://localhost/ || exit 1

# At startup: substitute env vars in nginx.conf template, then start nginx
CMD sh -c "envsubst '\${BACKEND_URL}' < /etc/nginx/templates/default.conf.template > /etc/nginx/conf.d/default.conf && nginx -g 'daemon off;'"