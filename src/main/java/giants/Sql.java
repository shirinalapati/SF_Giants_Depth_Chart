package giants;

import java.sql.*;
import java.util.*;

/** Small JDBC helpers. Values always use placeholders, never SQL concatenation. */
final class Sql {
    private Sql() {}

    static PreparedStatement prepare(Connection db, String sql, Object... values) throws SQLException {
        PreparedStatement statement = db.prepareStatement(sql);
        try {
            for (int i = 0; i < values.length; i++) statement.setObject(i + 1, values[i]);
            return statement;
        } catch (SQLException error) {
            statement.close();
            throw error;
        }
    }

    static int update(Connection db, String sql, Object... values) throws SQLException {
        try (PreparedStatement statement = prepare(db, sql, values)) {
            return statement.executeUpdate();
        }
    }

    static List<Map<String, Object>> rows(Connection db, String sql, Object... values) throws SQLException {
        try (PreparedStatement statement = prepare(db, sql, values);
             ResultSet result = statement.executeQuery()) {
            List<Map<String, Object>> rows = new ArrayList<>();
            ResultSetMetaData columns = result.getMetaData();
            while (result.next()) {
                Map<String, Object> row = new LinkedHashMap<>();
                for (int i = 1; i <= columns.getColumnCount(); i++) {
                    row.put(columns.getColumnLabel(i), result.getObject(i));
                }
                rows.add(row);
            }
            return rows;
        }
    }

    static int number(Connection db, String sql, Object... values) throws SQLException {
        try (PreparedStatement statement = prepare(db, sql, values);
             ResultSet result = statement.executeQuery()) {
            if (!result.next()) throw new SQLException("Expected one result row");
            return result.getInt(1);
        }
    }

    static boolean flag(Map<String, Object> row, String key) {
        return ((Number) row.get(key)).intValue() != 0;
    }
}
