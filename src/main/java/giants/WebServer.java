package giants;

import com.google.gson.*;
import com.sun.net.httpserver.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.SQLException;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;

/** Local HTTP adapter. Validation and SQL live in the logic/repository classes. */
final class WebServer implements AutoCloseable {
    private static final Gson JSON = new Gson();
    private static final Set<String> STATIC_FILES = Set.of("index.html", "style.css", "js/state.js", "js/depth.js",
        "js/picker.js", "js/moves.js", "js/summaries.js", "js/player-menu.js", "js/events.js",
        "present.html", "presentation.css", "js/slides.js", "js/presentation.js");
    private final Database database;
    private final Path staticDirectory;
    private final Clock clock;
    private final HttpServer server;
    private final ExecutorService executor = Executors.newFixedThreadPool(4);
    private final boolean hosted;

    WebServer(Database database, Path root, int port, Clock clock) throws IOException {
        this(database, root, "127.0.0.1", port, clock, false);
    }

    /** hosted: deployed behind a public web address (see the Dockerfile) instead of 127.0.0.1. */
    WebServer(Database database, Path root, String bindAddress, int port, Clock clock, boolean hosted) throws IOException {
        this.database = database;
        this.staticDirectory = root.resolve("static");
        this.clock = clock;
        this.hosted = hosted;
        server = HttpServer.create(new InetSocketAddress(bindAddress, port), 0);
        server.createContext("/", this::handle);
        server.setExecutor(executor);
    }

    void start() { server.start(); }
    int port() { return server.getAddress().getPort(); }
    @Override public void close() { server.stop(0); executor.shutdownNow(); }

    private void handle(HttpExchange exchange) throws IOException {
        try {
            String path = exchange.getRequestURI().getPath();
            if (!path.startsWith("/api/")) {
                serveStatic(exchange, path);
                return;
            }
            LocalDate today = LocalDate.now(clock);
            if (exchange.getRequestMethod().equals("GET")) {
                if (path.equals("/api/data")) {
                    send(exchange, 200, database.read(db -> ChartRepository.snapshot(db, today)));
                } else if (path.equals("/api/stats")) {
                    send(exchange, 200, database.read(ChartRepository::tables));
                } else if (path.equals("/api/candidates")) {
                    Map<String, String> query = query(exchange.getRequestURI().getRawQuery());
                    send(exchange, 200, database.read(db -> ChartRepository.candidates(db, query.getOrDefault("scope", "roster"),
                        query.getOrDefault("q", ""), query.getOrDefault("position", ""), today)));
                } else send(exchange, 404, Map.of("error", "Page not found"));
            } else if (exchange.getRequestMethod().equals("POST")) {
                checkOrigin(exchange);
                String contentType = exchange.getRequestHeaders().getFirst("Content-Type");
                if (contentType == null || !contentType.toLowerCase(Locale.ROOT).startsWith("application/json")) {
                    throw new IllegalArgumentException("Expected JSON request");
                }
                byte[] bytes = exchange.getRequestBody().readNBytes(20001);
                if (bytes.length > 20000) throw new IllegalArgumentException("Request is too large");
                JsonElement parsed = JsonParser.parseString(new String(bytes, StandardCharsets.UTF_8));
                if (!parsed.isJsonObject()) throw new IllegalArgumentException("Expected a JSON object");
                JsonObject request = parsed.getAsJsonObject();
                Object snapshot = database.write(db -> {
                    switch (path) {
                        case "/api/roster" -> RosterService.change(db, request, today);
                        case "/api/number" -> RosterService.updateNumber(db, request);
                        case "/api/inactive-start" -> RosterService.updateInactiveStart(db, request, today);
                        case "/api/remove" -> ChartRepository.removePosition(db, Input.integer(request, "playerId"), Input.text(request, "position", ""));
                        case "/api/reorder" -> ChartRepository.reorder(db, Input.text(request, "position", ""), Input.ids(request, "ids"), Input.ids(request, "expected"));
                        default -> throw new IllegalArgumentException("Unknown action");
                    }
                    return ChartRepository.snapshot(db, today);
                });
                send(exchange, 200, snapshot);
            } else send(exchange, 405, Map.of("error", "Method not allowed"));
        } catch (ChartRepository.Conflict error) {
            send(exchange, 409, Map.of("error", error.getMessage()));
        } catch (IllegalArgumentException | JsonParseException error) {
            send(exchange, 400, Map.of("error", error.getMessage() == null ? "Invalid request" : error.getMessage()));
        } catch (SQLException error) {
            System.err.println("Database operation failed: " + error.getMessage());
            send(exchange, 500, Map.of("error", "Could not save or read the database. Your change was not committed. Check the server console."));
        } catch (Exception error) {
            error.printStackTrace(System.err);
            send(exchange, 500, Map.of("error", "Unexpected server error. Check the server console."));
        } finally {
            exchange.close();
        }
    }

    private void checkOrigin(HttpExchange exchange) {
        String origin = exchange.getRequestHeaders().getFirst("Origin");
        String host = exchange.getRequestHeaders().getFirst("Host");
        if (hosted) {
            // A hosted copy answers to its public name, usually over https. A browser
            // change must still come from a page served at that same name.
            if (host == null || (origin != null && !origin.equals("https://" + host) && !origin.equals("http://" + host))) {
                throw new IllegalArgumentException("Open the application from its own address");
            }
            return;
        }
        Set<String> hosts = Set.of("127.0.0.1:" + port(), "localhost:" + port());
        if (!hosts.contains(host) || (origin != null && !origin.equals("http://" + host))) {
            throw new IllegalArgumentException("Open the application from its local server address");
        }
    }

    private static Map<String, String> query(String raw) {
        Map<String, String> result = new HashMap<>();
        if (raw == null) return result;
        for (String pair : raw.split("&")) {
            String[] parts = pair.split("=", 2);
            result.put(URLDecoder.decode(parts[0], StandardCharsets.UTF_8), parts.length == 2
                ? URLDecoder.decode(parts[1], StandardCharsets.UTF_8) : "");
        }
        return result;
    }

    private void serveStatic(HttpExchange exchange, String path) throws IOException {
        if (!exchange.getRequestMethod().equals("GET")) { send(exchange, 405, Map.of("error", "Method not allowed")); return; }
        String name = path.equals("/") ? "index.html" : path.substring(1);
        if (!STATIC_FILES.contains(name)) { send(exchange, 404, Map.of("error", "Page not found")); return; }
        String type = name.endsWith(".css") ? "text/css" : name.endsWith(".js") ? "text/javascript" : "text/html";
        byte[] bytes = Files.readAllBytes(staticDirectory.resolve(name));
        exchange.getResponseHeaders().set("Content-Type", type + "; charset=utf-8");
        exchange.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
        exchange.getResponseHeaders().set("Cache-Control", "no-store");
        exchange.sendResponseHeaders(200, bytes.length);
        exchange.getResponseBody().write(bytes);
    }

    private static void send(HttpExchange exchange, int status, Object value) throws IOException {
        byte[] bytes = JSON.toJson(value).getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        exchange.getResponseHeaders().set("Cache-Control", "no-store");
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
    }
}
