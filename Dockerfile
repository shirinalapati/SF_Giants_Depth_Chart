# Hosted copy of the depth chart (used for the Railway deployment).
# Local use does not need Docker: run `sh run.sh` instead.

FROM eclipse-temurin:17-jdk AS build
WORKDIR /app
COPY lib/ lib/
COPY src/main/java/ src/main/java/
RUN mkdir -p build/classes \
 && javac --release 17 -encoding UTF-8 -cp 'lib/*' -d build/classes src/main/java/giants/*.java

FROM eclipse-temurin:17-jre
WORKDIR /app
# "Today" for roster dates follows the team's time zone, not the server's UTC clock.
ENV TZ=America/Los_Angeles
COPY --from=build /app/build/classes build/classes
COPY lib/ lib/
COPY data/ data/
COPY db/create_schema.sql db/create_schema.sql
COPY static/ static/
# A new container has no database, so every deploy loads the demo CSVs again.
# --public listens on all interfaces at the platform's $PORT and accepts the public address.
CMD ["sh", "-c", "exec java -cp 'build/classes:lib/*' giants.App --public --port \"${PORT:-8000}\""]
