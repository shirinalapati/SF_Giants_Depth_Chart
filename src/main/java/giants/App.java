package giants;

import java.nio.file.*;
import java.time.Clock;

/** Command-line entry point; run.sh/run.bat set the working directory for us. */
public final class App {
    private App() {}

    public static void main(String[] args) {
        try {
            Path root = Path.of("").toAbsolutePath();
            Path dbFile = root.resolve("db/giants.db");
            int port = 8000;
            boolean initializeOnly = false;
            boolean generateSql = false;
            String bindAddress = "127.0.0.1";
            boolean hosted = false;
            for (int i = 0; i < args.length; i++) {
                switch (args[i]) {
                    case "--port" -> port = Integer.parseInt(args[++i]);
                    case "--db" -> dbFile = Path.of(args[++i]);
                    case "--initialize-only" -> initializeOnly = true;
                    case "--generate-sql" -> generateSql = true;
                    // Hosted copy only: listen on every interface and accept the public address.
                    case "--public" -> { hosted = true; bindAddress = "0.0.0.0"; }
                    default -> throw new IllegalArgumentException("Unknown option: " + args[i]);
                }
            }
            if (generateSql) {
                CsvData.generateSql(root.resolve("data"), root.resolve("db/initialize_data.sql"));
                System.out.println("Generated db/initialize_data.sql from the five CSVs.");
                return;
            }
            Database database = new Database(dbFile);
            database.initialize(root);
            if (initializeOnly) { System.out.println("Database ready: " + dbFile.toAbsolutePath()); return; }
            WebServer server = new WebServer(database, root, bindAddress, port, Clock.systemDefaultZone(), hosted);
            Runtime.getRuntime().addShutdownHook(new Thread(server::close));
            server.start();
            System.out.println(hosted ? "Giants depth chart: listening on port " + server.port() + " (hosted copy)"
                : "Giants depth chart: http://127.0.0.1:" + server.port());
            System.out.println("Press Ctrl+C to stop.");
        } catch (Exception error) {
            System.err.println("Could not start: " + error.getMessage());
            System.err.println("Check the README for Java, database permissions, and port configuration.");
            System.exit(1);
        }
    }
}
