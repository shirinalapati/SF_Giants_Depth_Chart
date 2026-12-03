package giants;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.*;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

/** Reads the supplied CSVs once. The same rows generate the submission SQL file. */
final class CsvData {
    // Import parents before children so foreign-key checks remain enabled.
    static final Map<String, List<String>> COLUMNS = new LinkedHashMap<>();
    static {
        COLUMNS.put("Positions", List.of("PositionCode", "PositionName"));
        COLUMNS.put("AllPlayers", List.of("PlayerID", "FirstName", "LastName", "Bat", "Throw", "Position"));
        COLUMNS.put("SFGiants", List.of("PlayerID", "JerseyNumber", "On26", "On40", "MiLB"));
        COLUMNS.put("SFDepth", List.of("PlayerID", "PositionCode", "DepthRank"));
        COLUMNS.put("Inactive", List.of("EntryID", "PlayerID", "Type", "StartDate", "EndDate", "Description", "EndEvent"));
    }
    private static final Set<String> INTEGERS = Set.of("PlayerID", "EntryID", "JerseyNumber", "DepthRank");
    private static final Set<String> FLAGS = Set.of("On26", "On40", "MiLB");

    private CsvData() {}

    /** Supports quoted commas, doubled quotes, CRLF and quoted multiline fields. */
    static List<List<String>> read(Path file) throws IOException {
        List<List<String>> rows = new ArrayList<>();
        List<String> row = new ArrayList<>();
        StringBuilder field = new StringBuilder();
        boolean quoted = false;
        boolean quoteClosed = false;
        try (PushbackReader reader = new PushbackReader(Files.newBufferedReader(file, StandardCharsets.UTF_8), 1)) {
            int value;
            boolean first = true;
            while ((value = reader.read()) != -1) {
                char ch = (char) value;
                if (first && ch == '\ufeff') { first = false; continue; }
                first = false;
                if (quoted) {
                    if (ch == '"') {
                        int next = reader.read();
                        if (next == '"') field.append('"');
                        else {
                            quoted = false;
                            quoteClosed = true;
                            if (next != -1) reader.unread(next);
                        }
                    } else field.append(ch);
                } else if (ch == ',' || ch == '\n' || ch == '\r') {
                    row.add(field.toString());
                    field.setLength(0);
                    quoteClosed = false;
                    if (ch != ',') {
                        if (ch == '\r') {
                            int next = reader.read();
                            if (next != '\n' && next != -1) reader.unread(next);
                        }
                        if (!(row.size() == 1 && row.get(0).isEmpty())) rows.add(row);
                        row = new ArrayList<>();
                    }
                } else if (ch == '"' && field.length() == 0 && !quoteClosed) quoted = true;
                else {
                    if (quoteClosed || ch == '"') throw new IOException("Malformed quotes in " + file.getFileName());
                    field.append(ch);
                }
            }
        }
        if (quoted) throw new IOException("Unclosed quoted field in " + file.getFileName());
        if (field.length() > 0 || !row.isEmpty() || quoteClosed) {
            row.add(field.toString());
            rows.add(row);
        }
        return rows;
    }

    private static List<List<Object>> values(Path directory, String table) throws IOException {
        List<List<String>> rows = read(directory.resolve(table + ".csv"));
        if (rows.size() < 16) throw new IOException(table + " requires at least 15 records for this submission");
        List<String> headers = rows.get(0);
        if (new HashSet<>(headers).size() != headers.size()) throw new IOException("Duplicate CSV header in " + table);
        if (!headers.containsAll(COLUMNS.get(table))) throw new IOException("Missing columns in " + table + ".csv");
        List<List<Object>> result = new ArrayList<>();
        for (int rowIndex = 1; rowIndex < rows.size(); rowIndex++) {
            List<String> row = rows.get(rowIndex);
            if (row.size() != headers.size()) throw new IOException(table + " row " + (rowIndex + 1) + ": wrong field count");
            List<Object> converted = new ArrayList<>();
            try {
                for (String column : COLUMNS.get(table)) {
                    String value = row.get(headers.indexOf(column)).trim();
                    if (value.isEmpty() || value.equalsIgnoreCase("NULL")) throw new IllegalArgumentException("Blank " + column);
                    if (INTEGERS.contains(column)) converted.add(Integer.parseInt(value));
                    else if (FLAGS.contains(column)) {
                        converted.add(switch (value.toUpperCase(Locale.ROOT)) {
                            case "T", "TRUE", "1" -> 1;
                            case "F", "FALSE", "0" -> 0;
                            default -> throw new IllegalArgumentException("Invalid boolean: " + value);
                        });
                    } else {
                        if (column.endsWith("Date") && !LocalDate.parse(value).toString().equals(value)) {
                            throw new IllegalArgumentException("Dates must be YYYY-MM-DD");
                        }
                        converted.add(value);
                    }
                }
            } catch (RuntimeException error) {
                throw new IOException(table + " row " + (rowIndex + 1) + ": " + error.getMessage(), error);
            }
            result.add(converted);
        }
        return result;
    }

    static void importAll(Connection db, Path directory) throws IOException, SQLException {
        for (var entry : COLUMNS.entrySet()) {
            String table = entry.getKey();
            String placeholders = String.join(",", Collections.nCopies(entry.getValue().size(), "?"));
            String sql = "INSERT INTO " + table + " (" + String.join(",", entry.getValue()) + ") VALUES (" + placeholders + ")";
            try (PreparedStatement insert = db.prepareStatement(sql)) {
                for (List<Object> row : values(directory, table)) {
                    for (int i = 0; i < row.size(); i++) insert.setObject(i + 1, row.get(i));
                    insert.addBatch();
                }
                insert.executeBatch();
            }
        }
        // Reject overlapping intervals; an exclusive end permits an IL15 -> IL60
        // transfer to end and begin on the same date.
        int overlaps = Sql.number(db, """
            SELECT count(*) FROM Inactive a JOIN Inactive b
              ON a.PlayerID=b.PlayerID AND a.EntryID<b.EntryID
             AND a.StartDate<b.EndDate AND b.StartDate<a.EndDate
            """);
        if (overlaps != 0) throw new IOException("Inactive.csv contains overlapping placements for a player");
        if (Sql.number(db, "SELECT count(*) FROM SFGiants WHERE On26=1") > 26) {
            throw new IOException("SFGiants.csv exceeds 26 active players");
        }
    }

    static void generateSql(Path directory, Path output) throws IOException {
        StringBuilder sql = new StringBuilder("-- GENERATED from data/*.csv by CsvData; do not edit player rows by hand.\n"
            + "-- Run create_schema.sql first on a new database. This is a one-time seed.\nPRAGMA foreign_keys = ON;\nBEGIN TRANSACTION;\n");
        for (var entry : COLUMNS.entrySet()) {
            for (List<Object> row : values(directory, entry.getKey())) {
                String literals = row.stream().map(value -> value instanceof Number ? value.toString()
                    : "'" + value.toString().replace("'", "''") + "'").collect(Collectors.joining(","));
                sql.append("INSERT INTO ").append(entry.getKey()).append(" (")
                    .append(String.join(",", entry.getValue())).append(") VALUES (").append(literals).append(");\n");
            }
        }
        sql.append("COMMIT;\n");
        Files.writeString(output, sql, StandardCharsets.UTF_8);
    }
}
