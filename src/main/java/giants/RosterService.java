package giants;

import com.google.gson.*;
import java.sql.*;
import java.time.LocalDate;
import java.util.*;

/** Roster business rules. All methods run inside Database.write's transaction. */
final class RosterService {
    static final Set<String> INACTIVE_TYPES = Set.of("IL7", "IL10", "IL15", "IL60", "Paternity", "Restricted");
    private static final Set<String> ACTIONS = Set.of("depth", "active", "reserve", "option", "DFA",
        "IL7", "IL10", "IL15", "IL60", "Paternity", "Restricted");
    private RosterService() {}

    static void change(Connection db, JsonObject request, LocalDate today) throws SQLException {
        int id = Input.integer(request, "playerId");
        String target = Input.text(request, "target", "depth");
        String position = Input.text(request, "position", "");
        if (!ACTIONS.contains(target)) throw new IllegalArgumentException("Unknown roster action");
        if (!position.isEmpty() && !Set.of("depth", "active", "reserve").contains(target)) {
            throw new IllegalArgumentException("Choose a position assignment or roster addition");
        }
        boolean exists = Sql.number(db, "SELECT count(*) FROM SFGiants WHERE PlayerID=?", id) == 1;
        if (!exists && !(Set.of("active", "reserve").contains(target) || (target.equals("depth") && !position.isEmpty()))) {
            throw new IllegalArgumentException("Choose a position or roster for a new player");
        }
        ChartRepository.ensurePlayer(db, id);
        Map<String, Object> player = ChartRepository.player(db, id, today);
        if (!position.isEmpty() && exists && !target.equals("depth")) {
            throw new IllegalArgumentException("Adding a position to an existing player must use Add New Position");
        }
        JsonElement movesValue = request.get("moves");
        if (movesValue != null && !movesValue.isJsonArray()) throw new IllegalArgumentException("Invalid corresponding move");
        JsonArray moves = movesValue == null ? new JsonArray() : movesValue.getAsJsonArray();
        if (moves.size() > 1) throw new IllegalArgumentException("Only one corresponding move is supported");
        boolean replacing = target.equals("DFA") || INACTIVE_TYPES.contains(target)
            || (Set.of("reserve", "option").contains(target) && Sql.flag(player, "On26"));
        for (JsonElement element : moves) {
            if (!element.isJsonObject()) throw new IllegalArgumentException("Invalid corresponding move");
            JsonObject move = element.getAsJsonObject();
            int otherId = Input.integer(move, "playerId");
            String action = Input.text(move, "action", "");
            if (otherId == id || target.equals("depth")) throw new IllegalArgumentException("Choose a different corresponding player");
            Map<String, Object> other = ChartRepository.player(db, otherId, today);
            if (!Sql.flag(other, "On40")) throw new IllegalArgumentException("Corresponding player must occupy a 40-man spot");
            if (replacing) {
                if (!action.equals("active") || Sql.flag(other, "On26") || !other.get("InactiveType").equals("")) {
                    throw new IllegalArgumentException("Choose a healthy 40-man reserve as the replacement");
                }
            } else if (!(action.equals("option") || action.equals("DFA") || INACTIVE_TYPES.contains(action))) {
                throw new IllegalArgumentException("Choose a corresponding move that frees roster space");
            }
            apply(db, otherId, action, move, today);
        }
        apply(db, id, target, request, today);
        if (!position.isEmpty()) ChartRepository.assign(db, id, position);
        checkCapacity(db, today);
    }

    private static void apply(Connection db, int id, String target, JsonObject request, LocalDate today) throws SQLException {
        if (target.equals("depth")) return;
        Map<String, Object> player = ChartRepository.player(db, id, today);
        String currentInactive = (String) player.get("InactiveType");
        boolean placement = INACTIVE_TYPES.contains(target);
        if (target.equals("DFA")) {
            release(db, id, today);
            return;
        }
        if (target.equals("option") && (!Sql.flag(player, "On26") || !Sql.flag(player, "On40"))) {
            throw new IllegalArgumentException("Only an active 26-man player can be optioned");
        }
        LocalDate when = placement || !currentInactive.isEmpty() ? Input.date(request, "date") : today;
        if (when.isAfter(today)) throw new IllegalArgumentException("Roster moves cannot start in the future");
        if (!currentInactive.isEmpty() && when.isBefore(LocalDate.parse((String) player.get("InactiveStartDate")))) {
            throw new IllegalArgumentException("Inactive End Date cannot precede the current Start Date");
        }
        LocalDate end = placement ? Input.date(request, "endDate") : when;
        String description = Input.text(request, "description", "");
        if (placement) {
            if (!Sql.flag(player, "On40") && currentInactive.isEmpty()) throw new IllegalArgumentException("Player must belong to the roster");
            if (!end.isAfter(today) || !end.isAfter(when)) throw new IllegalArgumentException("Expected Inactive End Date must be later than today and the start date");
            boolean pitcher = Set.of("P", "SP", "RP", "TWP").contains((String) player.get("PrimaryPosition"));
            if (target.equals("IL10") && pitcher) throw new IllegalArgumentException("Use the 15-day Injured List for pitchers");
            if (target.equals("IL15") && !pitcher) throw new IllegalArgumentException("Use the 10-day Injured List for position players");
            if (target.equals("IL7")) description = "Concussion";
            if (target.equals("Paternity")) description = "Paternity leave";
            if (target.equals("Restricted")) description = "Restricted list";
            if (description.isBlank()) throw new IllegalArgumentException("Enter an injury description");
        }
        if (!currentInactive.isEmpty()) {
            Sql.update(db, "UPDATE Inactive SET EndDate=?,EndEvent=? WHERE PlayerID=? AND StartDate<=? AND EndDate>?",
                when.toString(), placement ? "Transferred to " + target : "Returned to " + target,
                id, today.toString(), today.toString());
        }
        if (placement) {
            int overlaps = Sql.number(db, "SELECT count(*) FROM Inactive WHERE PlayerID=? AND StartDate<? AND EndDate>?",
                id, end.toString(), when.toString());
            if (overlaps > 0) throw new IllegalArgumentException("These dates overlap another inactive placement");
            Sql.update(db, "INSERT INTO Inactive (PlayerID,Type,StartDate,EndDate,Description,EndEvent) VALUES (?,?,?,?,?,?)",
                id, target, when.toString(), end.toString(), description, "Expected return");
        }
        int on26 = target.equals("active") ? 1 : 0;
        int on40 = Set.of("active", "reserve", "option", "IL7", "IL10", "IL15", "Paternity").contains(target) ? 1 : 0;
        int minor = Set.of("reserve", "option").contains(target) ? 1 : 0;
        Sql.update(db, "UPDATE SFGiants SET On26=?,On40=?,MiLB=? WHERE PlayerID=?", on26, on40, minor, id);
    }

    private static void release(Connection db, int id, LocalDate today) throws SQLException {
        List<String> positions = Sql.rows(db, "SELECT PositionCode FROM SFDepth WHERE PlayerID=?", id).stream()
            .map(row -> (String) row.get("PositionCode")).toList();
        // Historical placements remain attached to AllPlayers. Future planned
        // placements are cancelled when the player leaves this organization.
        Sql.update(db, "UPDATE Inactive SET EndDate=?,EndEvent='DFA / Trade' WHERE PlayerID=? AND StartDate<=? AND EndDate>?",
            today.toString(), id, today.toString(), today.toString());
        Sql.update(db, "DELETE FROM Inactive WHERE PlayerID=? AND StartDate>?", id, today.toString());
        Sql.update(db, "DELETE FROM SFGiants WHERE PlayerID=?", id);
        for (String code : positions) ChartRepository.saveOrder(db, code, ChartRepository.order(db, code));
    }

    static void updateNumber(Connection db, JsonObject request) throws SQLException {
        int id = Input.integer(request, "playerId");
        // The browser sends -1 for a blank number; never store SQL NULL.
        int number = Input.integer(request, "number");
        if (number < -1 || number > 99) throw new IllegalArgumentException("Jersey number must be 0–99 or blank");
        if (Sql.update(db, "UPDATE SFGiants SET JerseyNumber=? WHERE PlayerID=?", number, id) != 1) {
            throw new IllegalArgumentException("Player is not on the team");
        }
    }

    static void checkCapacity(Connection db, LocalDate today) throws SQLException {
        List<Map<String, Object>> players = ChartRepository.players(db, today);
        long active = players.stream().filter(player -> Sql.flag(player, "On26")).count();
        long forty = players.stream().filter(player -> Sql.flag(player, "On40")).count();
        if (active > 26 || forty > 40) {
            throw new IllegalArgumentException("Roster would have " + active + "/26 active and " + forty
                + "/40 total. Choose a corresponding move that frees the required space.");
        }
    }
}
