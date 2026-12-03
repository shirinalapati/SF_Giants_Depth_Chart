package giants;

import com.google.gson.*;
import java.sql.*;
import java.time.LocalDate;
import java.util.*;

/** Roster business rules. All methods run inside Database.write's transaction. */
final class RosterService {
    static final Set<String> INACTIVE_TYPES = Set.of("IL7", "IL10", "IL15", "IL60", "Paternity", "Restricted");
    private static final Set<String> PROJECTED_TYPES = Set.of("IL60", "Restricted");
    private static final LocalDate LEAGUE_START = LocalDate.of(2027, 3, 25);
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
        List<Integer> originalOrder = position.isEmpty() ? List.of() : ChartRepository.order(db, position);
        int depthRank = request.has("depthRank") ? Input.integer(request, "depthRank") : originalOrder.size() + 1;
        if (!position.isEmpty()) {
            if (request.has("expectedOrder") && !originalOrder.equals(Input.ids(request, "expectedOrder"))) {
                throw new ChartRepository.Conflict("This position changed in another window. Refresh and try again.");
            }
            if (depthRank < 1 || depthRank > originalOrder.size() + 1) {
                throw new IllegalArgumentException("Invalid depth rank");
            }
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
        if (moves.size() > 2) throw new IllegalArgumentException("At most two corresponding moves are supported");
        boolean replacing = target.equals("DFA") || INACTIVE_TYPES.contains(target)
            || (Set.of("reserve", "option").contains(target) && Sql.flag(player, "On26"));
        Set<Integer> chosen = new HashSet<>();
        for (JsonElement element : moves) {
            if (!element.isJsonObject()) throw new IllegalArgumentException("Invalid corresponding move");
            JsonObject move = element.getAsJsonObject();
            int otherId = Input.integer(move, "playerId");
            String action = Input.text(move, "action", "");
            if (otherId == id || target.equals("depth") || !chosen.add(otherId)) throw new IllegalArgumentException("Choose a different corresponding player");
            if (chosen.size() == 2) {
                List<Map<String,Object>> roster = ChartRepository.players(db, today);
                long active = roster.stream().filter(p -> Sql.flag(p,"On26")).count() - (Sql.flag(player,"On26") ? 1 : 0) + (target.equals("active") ? 1 : 0);
                long forty = roster.stream().filter(p -> countsToward40(p,today)).count() - (countsToward40(player,today) ? 1 : 0) + (targetCountsToward40(target,today) ? 1 : 0);
                if (active <= 26 && forty <= 40) throw new IllegalArgumentException("A second corresponding move is not necessary");
            }
            Map<String, Object> other = ChartRepository.player(db, otherId, today);
            if (!countsToward40(other,today)) throw new IllegalArgumentException("Corresponding player must occupy a 40-man spot");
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
        if (!position.isEmpty()) {
            // Preserve the selected insertion point even if a paired DFA removed
            // someone above it or the player named in the dropdown.
            Set<Integer> preceding = new HashSet<>(originalOrder.subList(0, depthRank - 1));
            int insertionRank = 1 + (int) ChartRepository.order(db, position).stream().filter(preceding::contains).count();
            ChartRepository.assign(db, id, position, insertionRank);
        }
        checkCapacity(db, today);
    }

    private static void apply(Connection db, int id, String target, JsonObject request, LocalDate today) throws SQLException {
        if (target.equals("depth")) return;
        Map<String, Object> player = ChartRepository.player(db, id, today);
        String currentInactive = (String) player.get("InactiveType");
        validateTransition(player, target);
        boolean placement = INACTIVE_TYPES.contains(target);
        if (target.equals("DFA")) {
            release(db, id, today);
            return;
        }
        if (target.equals("option") && (!Sql.flag(player, "On26") || !Sql.flag(player, "On40"))) {
            throw new IllegalArgumentException("Only an active 26-man player can be optioned");
        }
        LocalDate when = placement || !currentInactive.isEmpty() ? Input.date(request, "date") : today;
        boolean projectedSource = PROJECTED_TYPES.contains(currentInactive);
        boolean projectedTarget = PROJECTED_TYPES.contains(target);
        if (when.isAfter(today) && !(projectedTarget || (!placement && projectedSource))) throw new IllegalArgumentException("Roster moves cannot start in the future");
        if (placement && !(projectedSource && projectedTarget && when.isAfter(today))) {
            if (when.isBefore(today.minusDays(3)) || when.isAfter(today.plusDays(3))) throw new IllegalArgumentException("New placements must start within three days of today");
        }
        if (!currentInactive.isEmpty() && when.isBefore(LocalDate.parse((String) player.get("InactiveStartDate")))) {
            throw new IllegalArgumentException("Inactive End Date cannot precede the current Start Date");
        }
        LocalDate end = placement ? seasonEnd(when.isAfter(today) ? when : today) : when;
        String description = Input.text(request, "description", "");
        if (placement) {
            boolean pitcher = Set.of("P", "SP", "RP", "TWP").contains((String) player.get("PrimaryPosition"));
            if (target.equals("IL10") && pitcher) throw new IllegalArgumentException("Use the 15-day Injured List for pitchers");
            if (target.equals("IL15") && !pitcher) throw new IllegalArgumentException("Use the 10-day Injured List for position players");
            requireDescription(description);
        }
        if (!currentInactive.isEmpty()) {
            Sql.update(db, "UPDATE Inactive SET EndDate=?,EndEvent=? WHERE EntryID=?",
                when.toString(), placement ? "Transferred to " + target : target.equals("active") ? "Reinstated to 26-man Roster" : "Reinstated to 40-man Roster",
                player.get("InactiveEntryID"));
        }
        if (placement) {
            int overlaps = Sql.number(db, "SELECT count(*) FROM Inactive WHERE PlayerID=? AND StartDate<? AND EndDate>?",
                id, end.toString(), when.toString());
            if (overlaps > 0) throw new IllegalArgumentException("These dates overlap another inactive placement");
            Sql.update(db, "INSERT INTO Inactive (PlayerID,Type,StartDate,EndDate,Description,EndEvent) VALUES (?,?,?,?,?,?)",
                id, target, when.toString(), end.toString(), description, "TBD");
        }
        int on26 = target.equals("active") ? 1 : 0;
        int on40 = Set.of("active", "reserve", "option", "IL7", "IL10", "IL15", "Paternity").contains(target) ? 1 : 0;
        int minor = Set.of("reserve", "option").contains(target) ? 1 : 0;
        Sql.update(db, "UPDATE SFGiants SET On26=?,On40=?,MiLB=? WHERE PlayerID=?", on26, on40, minor, id);
    }

    private static void validateTransition(Map<String, Object> player, String target) {
        String status = (String) player.get("InactiveType");
        Set<String> allowed;
        if (status.equals("IL60")) {
            allowed = Set.of("active", "reserve", "Restricted", "DFA");
        } else if (status.equals("IL7")) {
            boolean pitcher = Set.of("P", "SP", "RP", "TWP").contains((String) player.get("PrimaryPosition"));
            allowed = Set.of("active", "reserve", pitcher ? "IL15" : "IL10", "IL60", "Restricted", "DFA");
        } else if (Set.of("IL10", "IL15").contains(status)
                || (status.isEmpty() && !Sql.flag(player, "On26"))) {
            allowed = status.isEmpty() && Sql.flag(player, "On40")
                ? Set.of("active", "IL60", "Restricted", "DFA")
                : Set.of("active", "reserve", "IL60", "Restricted", "DFA");
        } else {
            // Active players keep all appropriate placement options. The existing
            // Paternity and Restricted transitions also retain their previous rules.
            Set<String> choices = new HashSet<>(ACTIONS);
            choices.remove("depth");
            if (!status.isEmpty()) choices.remove(status);
            else choices.remove("active");
            allowed = choices;
        }
        if (!allowed.contains(target)) throw new IllegalArgumentException("That destination is not available for the player's current status");
    }

    static void updateInactiveStart(Connection db, JsonObject request, LocalDate today) throws SQLException {
        int id = Input.integer(request, "playerId");
        LocalDate start = Input.date(request, "date");
        Map<String, Object> player = ChartRepository.player(db, id, today);
        String type = (String) player.get("InactiveType");
        if (type.isEmpty()) throw new IllegalArgumentException("Player has no current inactive placement");
        // Match the same current placement selected by ChartRepository, including
        // the intentionally future-dated 60-day entries. Dates and descriptions
        // can be corrected independently of roster status and history.
        Map<String, Object> entry = Sql.rows(db, """
            SELECT * FROM Inactive WHERE PlayerID=? AND Type=? AND StartDate=? AND EndDate>?
            ORDER BY EntryID DESC LIMIT 1
            """, id, type, player.get("InactiveStartDate"), today.toString()).get(0);
        int entryId = ((Number) entry.get("EntryID")).intValue();
        String end = (String) entry.get("EndDate");
        if (!start.isBefore(LocalDate.parse(end))) throw new IllegalArgumentException("Start date must be before the inactive end date");
        if (start.isBefore(LEAGUE_START) && !start.toString().equals(entry.get("StartDate"))) throw new IllegalArgumentException("Start date cannot be earlier than March 25, 2027");
        if (start.isAfter(today) && !PROJECTED_TYPES.contains(type)) throw new IllegalArgumentException("Start date cannot be in the future");
        if (Sql.number(db, "SELECT count(*) FROM Inactive WHERE PlayerID=? AND EntryID<>? AND StartDate<? AND EndDate>?",
                id, entryId, end, start.toString()) > 0) {
            throw new IllegalArgumentException("Start date overlaps another inactive placement");
        }
        String description = (String) entry.get("Description");
        if (request.has("description")) {
            description = Input.text(request, "description", "");
        }
        requireDescription(description);
        Sql.update(db, "UPDATE Inactive SET StartDate=?,Description=? WHERE EntryID=?", start.toString(), description, entryId);
    }

    private static void requireDescription(String description) {
        if (description.codePoints().allMatch(c -> Character.isWhitespace(c) || Character.isSpaceChar(c))) {
            throw new IllegalArgumentException("Enter an inactive description");
        }
    }

    // Use the next November 2 as a non-NULL placeholder, not a medical estimate.
    // A placement on or after November 2 belongs to the following season.
    private static LocalDate seasonEnd(LocalDate today) {
        LocalDate end = LocalDate.of(today.getYear(), 11, 2);
        return end.isAfter(today) ? end : end.plusYears(1);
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
        long forty = players.stream().filter(player -> countsToward40(player,today)).count();
        if (active > 26 || forty > 40) {
            throw new IllegalArgumentException("Roster would have " + active + "/26 active and " + forty
                + "/40 total. Choose a corresponding move that frees the required space.");
        }
    }

    // A projected 60-day placement does not free an offseason roster spot.
    // Keep the stored flags and inactive records unchanged.
    static boolean countsToward40(Map<String,Object> player, LocalDate today) {
        String status = (String) player.get("InactiveType");
        return Sql.flag(player,"On40") || ("IL60".equals(status) && today.isBefore(LEAGUE_START));
    }

    private static boolean targetCountsToward40(String target, LocalDate today) {
        return Set.of("active","reserve","option","IL7","IL10","IL15","Paternity").contains(target)
            || (target.equals("IL60") && today.isBefore(LEAGUE_START));
    }
}
