FROM maven:3.9.9-eclipse-temurin-17 AS build
WORKDIR /workspace
COPY pom.xml ./
COPY src ./src
RUN mvn -B test package

FROM eclipse-temurin:17-jre
RUN groupadd --system appgroup && useradd --system --gid appgroup appuser
WORKDIR /app
COPY --from=build /workspace/target/SocialPulse-0.0.1-SNAPSHOT.jar /app/socialpulse.jar
RUN chown appuser:appgroup /app/socialpulse.jar
USER appuser
ENV PORT=8080
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD curl -fsS http://127.0.0.1:${PORT}/api/auth/health || exit 1
ENTRYPOINT ["java", "-Djdk.httpclient.keepalive.timeout=15", "-Djdk.httpclient.keepalive.timeout.h2=15", "-Djdk.httpclient.connectionPoolSize=32", "-jar", "/app/socialpulse.jar"]
