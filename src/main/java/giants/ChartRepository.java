package giants;

import java.sql.*;
import java.time.LocalDate;
import java.util.*;

/** SELECTs for the UI and SQL operations on position assignments. */
final class ChartRepository {
    private ChartRepository() {}

    static List<Map<String, Object>> players(Connection db, LocalDate today) throws SQLException {
        // Roster flags describe membership. An inactive interval masks active
        // membership and, for IL60/Restricted, the 40-man count. Expired entries
        // do not set On26: returning a player still requires an explicit move.
        List<Map<String, Object>> players = Sql.rows(db, """
            SELECT a.PlayerID, a.FirstName, a.LastName, a.Bat, a.Throw,
                   a.Position AS PrimaryPosition, s.JerseyNumber,
                   CASE WHEN i.EntryID IS NULL THEN s.On26 ELSE 0 END AS On26,
                   CASE WHEN i.Type IN ('IL60','Restricted') THEN 0 ELSE s.On40 END AS On40,
                   s.MiLB, COALESCE(i.Type,'') AS InactiveType,
                   COALESCE(i.StartDate,'') AS InactiveStartDate, COALESCE(i.EntryID,0) AS InactiveEntryID
              FROM SFGiants s JOIN AllPlayers a ON a.PlayerID=s.PlayerID
              LEFT JOIN Inactive i ON i.EntryID=(
                  SELECT entry.EntryID FROM Inactive entry
                  WHERE entry.PlayerID=s.PlayerID AND (entry.StartDate<=? OR entry.Type IN ('IL60','Restricted')) AND entry.EndDate>?
                    AND entry.EndDate>entry.StartDate
                    AND NOT (entry.Type IN ('IL60','Restricted') AND (entry.EndEvent LIKE 'Reinstated to %' OR entry.EndEvent LIKE 'Transferred to %' OR entry.EndEvent='DFA / Trade'))
                  ORDER BY entry.StartDate DESC, entry.EntryID DESC LIMIT 1)
             ORDER BY a.LastName, a.FirstName
            """, today.toString(), today.toString());
        for (Map<String, Object> player : players) {
            for (String type : RosterService.INACTIVE_TYPES) {
                player.put(type, type.equals(player.get("InactiveType")) ? 1 : 0);
            }
        }
        return players;
    }

    static Map<String, Object> player(Connection db, int id, LocalDate today) throws SQLException {
        return players(db, today).stream().filter(row -> ((Number) row.get("PlayerID")).intValue() == id)
            .findFirst().orElseThrow(() -> new IllegalArgumentException("Player is not in the team's depth or roster"));
    }

    static Map<String, Object> snapshot(Connection db, LocalDate today) throws SQLException {
        Map<String, Object> result = new LinkedHashMap<>();
        // These API keys preserve the existing browser interface. The actual
        // database tables are named SFGiants and SFDepth, as in the source files.
        result.put("Today", today.toString());
        result.put("Players", players(db, today));
        result.put("Positions", Sql.rows(db, "SELECT * FROM Positions ORDER BY rowid"));
        result.put("Depth", Sql.rows(db, "SELECT * FROM SFDepth ORDER BY PositionCode,DepthRank"));
        result.put("Inactive", Sql.rows(db, "SELECT *, Type AS InactiveType FROM Inactive ORDER BY StartDate,EntryID"));
        return result;
    }

    /**
     * Read-only table summary for the presentation: row count, declared NOT NULL
     * columns, stored NULL values and foreign keys for each of the five tables.
     * Table names come from the fixed CsvData list and column names from SQLite's
     * own catalog; nothing from the request is placed in this SQL.
     */
    static List<Map<String, Object>> tables(Connection db) throws SQLException {
        List<Map<String, Object>> result = new ArrayList<>();
        for (String table : CsvData.COLUMNS.keySet()) {
            List<Map<String, Object>> columns = Sql.rows(db, "SELECT name, \"notnull\" AS required FROM pragma_table_info(?)", table);
            StringJoiner nulls = new StringJoiner(" + ");
            for (Map<String, Object> column : columns) nulls.add("(\"" + column.get("name") + "\" IS NULL)");
            List<String> keys = new ArrayList<>();
            for (Map<String, Object> key : Sql.rows(db, "SELECT \"from\" AS source, \"table\" AS target, \"to\" AS field FROM pragma_foreign_key_list(?) ORDER BY id, seq", table)) {
                keys.add(key.get("source") + " → " + key.get("target") + "." + key.get("field"));
            }
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("Table", table);
            row.put("Rows", Sql.number(db, "SELECT count(*) FROM " + table));
            row.put("Columns", columns.size());
            row.put("NotNullColumns", columns.stream().filter(column -> Sql.flag(column, "required")).count());
            row.put("NullValues", Sql.number(db, "SELECT COALESCE(SUM(" + nulls + "), 0) FROM " + table));
            row.put("ForeignKeys", keys);
            result.add(row);
        }
        return result;
    }

    static List<Map<String, Object>> candidates(Connection db, String scope, String query, String position,
                                                 LocalDate today) throws SQLException {
        if (!Set.of("roster", "all").contains(scope)) throw new IllegalArgumentException("Invalid search scope");
        query = query.strip();
        if (query.length() > 100) throw new IllegalArgumentException("Name search is too long");
        if (scope.equals("all") && query.length() < 2) return List.of();
        // LIKE parameters escape user wildcards. The scope clause is chosen from
        // two fixed statements; no user input becomes executable SQL.
        String pattern = "%" + query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
        String inDepth = """
            EXISTS (SELECT 1 FROM SFGiants s WHERE s.PlayerID=a.PlayerID AND
                (s.On26=1 OR s.On40=1 OR EXISTS (SELECT 1 FROM SFDepth d WHERE d.PlayerID=s.PlayerID)
                 OR EXISTS (SELECT 1 FROM Inactive i WHERE i.PlayerID=s.PlayerID AND (i.StartDate<=? OR i.Type IN ('IL60','Restricted')) AND i.EndDate>? AND i.EndDate>i.StartDate
                   AND NOT (i.Type IN ('IL60','Restricted') AND (i.EndEvent LIKE 'Reinstated to %' OR i.EndEvent LIKE 'Transferred to %' OR i.EndEvent='DFA / Trade')))))
            """;
        String sql = "SELECT a.*, " + inDepth + " AS OnRoster, "
            + "EXISTS (SELECT 1 FROM SFDepth d WHERE d.PlayerID=a.PlayerID AND d.PositionCode=?) AS Assigned "
            + "FROM AllPlayers a WHERE (a.FirstName || ' ' || a.LastName) LIKE ? ESCAPE '\\' "
            + (scope.equals("roster") ? "AND " + inDepth : "")
            + " ORDER BY a.LastName COLLATE NOCASE,a.FirstName COLLATE NOCASE LIMIT 50";
        Object[] values = scope.equals("roster")
            ? new Object[]{today.toString(), today.toString(), position, pattern, today.toString(), today.toString()}
            : new Object[]{today.toString(), today.toString(), position, pattern};
        return Sql.rows(db, sql, values);
    }

    static void ensurePlayer(Connection db, int id) throws SQLException {
        if (Sql.number(db, "SELECT count(*) FROM AllPlayers WHERE PlayerID=?", id) == 0) {
            throw new IllegalArgumentException("Player was not found in All Players");
        }
        Sql.update(db, "INSERT OR IGNORE INTO SFGiants (PlayerID,JerseyNumber,On26,On40,MiLB) VALUES (?,-1,0,0,1)", id);
    }

    static void assign(Connection db, int id, String position, int insertionRank) throws SQLException {
        if (Sql.number(db, "SELECT count(*) FROM Positions WHERE PositionCode=?", position) == 0) {
            throw new IllegalArgumentException("Unknown position");
        }
        if (Sql.number(db, "SELECT count(*) FROM SFDepth WHERE PlayerID=? AND PositionCode=?", id, position) != 0) {
            throw new IllegalArgumentException("Player is already assigned to this position");
        }
        int rank = Sql.number(db, "SELECT COALESCE(MAX(DepthRank),0)+1 FROM SFDepth WHERE PositionCode=?", position);
        Sql.update(db, "INSERT INTO SFDepth (PlayerID,PositionCode,DepthRank) VALUES (?,?,?)", id, position, rank);
        if (insertionRank < rank) {
            List<Integer> ordered = new ArrayList<>(order(db, position));
            ordered.remove(Integer.valueOf(id));
            ordered.add(insertionRank - 1, id);
            saveOrder(db, position, ordered);
        }
    }

    static List<Integer> order(Connection db, String position) throws SQLException {
        return Sql.rows(db, "SELECT PlayerID FROM SFDepth WHERE PositionCode=? ORDER BY DepthRank", position).stream()
            .map(row -> ((Number) row.get("PlayerID")).intValue()).toList();
    }

    static void reorder(Connection db, String position, List<Integer> ids, List<Integer> expected) throws SQLException {
        List<Integer> current = order(db, position);
        if (!current.equals(expected)) throw new Conflict("This position changed in another window. Refresh and try again.");
        if (current.isEmpty() || ids.size() != current.size() || new HashSet<>(ids).size() != ids.size()
            || !new HashSet<>(current).equals(new HashSet<>(ids))) {
            throw new IllegalArgumentException("The order must contain each assigned player exactly once");
        }
        saveOrder(db, position, ids);
    }

    static void saveOrder(Connection db, String position, List<Integer> ids) throws SQLException {
        // SQLite checks UNIQUE after each UPDATE. Move ranks above the old range
        // before assigning 1..n, so swapping ranks cannot temporarily collide.
        int offset = Sql.number(db, "SELECT COALESCE(MAX(DepthRank),0)+1 FROM SFDepth WHERE PositionCode=?", position);
        Sql.update(db, "UPDATE SFDepth SET DepthRank=DepthRank+? WHERE PositionCode=?", offset, position);
        try (PreparedStatement update = db.prepareStatement("UPDATE SFDepth SET DepthRank=? WHERE PlayerID=? AND PositionCode=?")) {
            for (int i = 0; i < ids.size(); i++) {
                update.setInt(1, i + 1);
                update.setInt(2, ids.get(i));
                update.setString(3, position);
                update.addBatch();
            }
            update.executeBatch();
        }
    }

    static void removePosition(Connection db, int id, String position) throws SQLException {
        if (Sql.update(db, "DELETE FROM SFDepth WHERE PlayerID=? AND PositionCode=?", id, position) != 1) {
            throw new IllegalArgumentException("Position assignment no longer exists");
        }
        saveOrder(db, position, order(db, position));
        // An unrostered MiLB player with no assignments is no longer in Depth.
        // Keep their global identity and any historical inactive placements.
        Sql.update(db, """
            DELETE FROM SFGiants WHERE PlayerID=? AND On26=0 AND On40=0
              AND NOT EXISTS (SELECT 1 FROM SFDepth WHERE PlayerID=?)
              AND NOT EXISTS (SELECT 1 FROM Inactive WHERE PlayerID=? AND EndDate>date('now','localtime'))
            """, id, id, id);
    }

    static final class Conflict extends IllegalArgumentException {
        Conflict(String message) { super(message); }
    }
}
