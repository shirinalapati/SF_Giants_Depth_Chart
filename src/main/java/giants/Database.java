package giants;

import java.io.IOException;
import java.nio.file.*;
import java.sql.*;

/** Owns connections and one-time initialization. Never overwrites an existing DB. */
final class Database {
    private final Path file;

    Database(Path file) { this.file = file.toAbsolutePath().normalize(); }

    Connection connect() throws SQLException {
        Connection db = DriverManager.getConnection("jdbc:sqlite:" + file);
        try (Statement statement = db.createStatement()) {
            statement.execute("PRAGMA foreign_keys = ON");
            statement.execute("PRAGMA busy_timeout = 5000");
        } catch (SQLException error) {
            db.close();
            throw error;
        }
        return db;
    }

    void initialize(Path root) throws Exception {
        Files.createDirectories(file.getParent());
        // CREATE_NEW makes ownership of a new database unambiguous. A failed
        // import is rolled back and only the file created here may be removed.
        try {
            Files.createFile(file);
        } catch (FileAlreadyExistsException existing) {
            verifyExisting();
            return;
        }
        boolean complete = false;
        try (Connection db = connect()) {
            db.setAutoCommit(false);
            try {
                runSchema(db, root.resolve("db/create_schema.sql"));
                CsvData.importAll(db, root.resolve("data"));
                db.commit();
                complete = true;
            } catch (Exception error) {
                db.rollback();
                throw error;
            }
        } finally {
            if (!complete) Files.deleteIfExists(file);
        }
    }

    private void verifyExisting() throws SQLException, IOException {
        try (Connection db = connect()) {
            if (Sql.number(db, "PRAGMA user_version") != 1) {
                throw new IOException("Existing database has an unsupported schema. Keep a backup and choose a new --db path.");
            }
            for (String table : CsvData.COLUMNS.keySet()) {
                if (Sql.number(db, "SELECT count(*) FROM sqlite_master WHERE type='table' AND name=?", table) != 1) {
                    throw new IOException("Existing database is missing " + table + "; it has not been modified.");
                }
            }
        }
    }

    static void runSchema(Connection db, Path schema) throws IOException, SQLException {
        // This project's schema has no triggers or semicolons in literals.
        String text = Files.readString(schema).replaceAll("(?m)^\\s*--.*$", "");
        try (Statement statement = db.createStatement()) {
            for (String sql : text.split(";")) if (!sql.isBlank()) statement.execute(sql);
        }
    }

    @FunctionalInterface
    interface Work<T> { T run(Connection db) throws Exception; }

    <T> T read(Work<T> work) throws Exception {
        try (Connection db = connect()) {
            // A snapshot's multiple SELECTs see the same committed version.
            db.setAutoCommit(false);
            try {
                T result = work.run(db);
                db.commit();
                return result;
            } catch (Exception error) {
                db.rollback();
                throw error;
            }
        }
    }

    synchronized <T> T write(Work<T> work) throws Exception {
        try (Connection db = connect(); Statement transaction = db.createStatement()) {
            // Lock before reading ranks/counts; another window cannot slip a
            // conflicting update between validation and the final writes.
            transaction.execute("BEGIN IMMEDIATE");
            try {
                T result = work.run(db);
                transaction.execute("COMMIT");
                return result;
            } catch (Exception error) {
                transaction.execute("ROLLBACK");
                throw error;
            }
        }
    }
}
