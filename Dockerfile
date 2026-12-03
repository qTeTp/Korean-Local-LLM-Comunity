# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS frontend
WORKDIR /build
COPY package.json package-lock.json ./
RUN --mount=type=secret,id=node_ca \
    if [ -s /run/secrets/node_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/node_ca; fi; \
    npm ci
COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
RUN npm run typecheck && VITE_ENABLE_POSTS_API=true npm run build

FROM maven:3.9.12-eclipse-temurin-21 AS backend
WORKDIR /build
COPY backend/pom.xml ./
COPY backend/src ./src
COPY --from=frontend /build/dist ./src/main/resources/static
RUN --mount=type=secret,id=maven_settings,target=/root/.m2/settings.xml \
    --mount=type=secret,id=java_trust_store \
    if [ -s /run/secrets/java_trust_store ]; then export MAVEN_OPTS="-Djavax.net.ssl.trustStore=/run/secrets/java_trust_store"; fi; \
    mvn --batch-mode --no-transfer-progress verify

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=backend /build/target/local-ai-lab-0.1.0-SNAPSHOT.jar ./app.jar
ENV SPRING_PROFILES_ACTIVE=render
EXPOSE 10000
USER 10001:10001
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=50.0", "-XX:+UseSerialGC", "-jar", "/app/app.jar"]
