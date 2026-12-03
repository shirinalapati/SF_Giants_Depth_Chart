package giants;

import com.google.gson.*;
import java.net.URI;
import java.net.http.*;
import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;

/** Integration tests use copies of the imported DB, never the user's saved DB. */
public final class ProjectTests {
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 1);
    /** Test fixture: a future, non-IL60 placement for Willy Adames. */
    private static final String PLANNED_PATERNITY = "INSERT INTO Inactive (PlayerID,Type,StartDate,EndDate,Description,EndEvent)"
        + " VALUES (642715,'Paternity','2027-01-10','2027-01-13','Paternity leave','Expected return')";
    private static Path root;
    private static Path temporary;
    private static Path seed;
    private static int passed;

    @FunctionalInterface interface Test { void run(Database database) throws Exception; }

    private static void check(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }

    private static JsonObject json(String text) { return JsonParser.parseString(text).getAsJsonObject(); }

    private static void move(Database database, String text) throws Exception {
        database.write(db -> { RosterService.change(db, json(text), TODAY); return null; });
    }

    private static void rejected(Database database, String text) throws Exception {
        rejected(database, text, "");
    }

    /** Expects the move to fail, and when a reason is given, for that reason. */
    private static void rejected(Database database, String text, String reason) throws Exception {
        String message = null;
        try { move(database, text); } catch (IllegalArgumentException expected) { message = String.valueOf(expected.getMessage()); }
        check(message != null, "Invalid roster move was accepted");
        check(message.contains(reason), "Rejected for the wrong reason: " + message);
    }

    /**
     * Tops the rosters up to the given counts with catalog players from outside the
     * organization, so capacity tests do not depend on how full the CSV rosters are.
     * Active additions also take a 40-man spot, and the 40-man count uses the
     * application's rule (planned IL60 stints count until March 25, 2027).
     */
    private static void fill(Database database, int active, int forty) throws Exception {
        database.write(db -> {
            List<Map<String, Object>> players = ChartRepository.players(db, TODAY);
            long onActive = players.stream().filter(player -> Sql.flag(player, "On26")).count();
            long onForty = players.stream().filter(player -> RosterService.countsToward40(player, TODAY)).count();
            List<Integer> spare = Sql.rows(db, """
                SELECT PlayerID FROM AllPlayers
                WHERE PlayerID NOT IN (SELECT PlayerID FROM SFGiants)
                  AND PlayerID NOT IN (SELECT PlayerID FROM Inactive)
                  AND PlayerID NOT IN (699060, 671096)
                ORDER BY PlayerID LIMIT 40
                """).stream().map(row -> ((Number) row.get("PlayerID")).intValue()).toList();
            int next = 0;
            for (; onActive < active; onActive++, onForty++) {
                Sql.update(db, "INSERT INTO SFGiants (PlayerID,JerseyNumber,On26,On40,MiLB) VALUES (?,-1,1,1,0)", spare.get(next++));
            }
            for (; onForty < forty; onForty++) {
                Sql.update(db, "INSERT INTO SFGiants (PlayerID,JerseyNumber,On26,On40,MiLB) VALUES (?,-1,0,1,1)", spare.get(next++));
            }
            RosterService.checkCapacity(db, TODAY);
            return null;
        });
    }

    private static void test(String name, Test test) throws Exception {
        Path file = temporary.resolve("case-" + passed + ".db");
        Files.copy(seed, file);
        test.run(new Database(file));
        passed++;
        System.out.println("PASS " + name);
    }

    public static void main(String[] args) throws Exception {
        root = Path.of("").toAbsolutePath();
        temporary = Files.createTempDirectory("giants-tests-");
        seed = temporary.resolve("seed.db");
        new Database(seed).initialize(root);
        try {
            test("All five CSVs import exactly, with no NULL or empty fields", database -> database.read(db -> {
                for (String table : CsvData.COLUMNS.keySet()) {
                    // The CSVs are the source of truth: every data row must arrive, and each table needs 15+.
                    int expected = CsvData.read(root.resolve("data/" + table + ".csv")).size() - 1;
                    check(expected >= 15, table + " has fewer than 15 records");
                    check(Sql.number(db, "SELECT count(*) FROM " + table) == expected, table + " row count");
                    for (Map<String,Object> row : Sql.rows(db, "SELECT * FROM " + table)) {
                        for (Object value : row.values()) check(value != null && !value.toString().isBlank(), table + " missing value");
                    }
                }
                check(Sql.rows(db,"PRAGMA foreign_key_check").isEmpty(), "Foreign keys");
                check(Sql.rows(db,"PRAGMA integrity_check").get(0).containsValue("ok"), "Integrity");
                return null;
            }));
            test("Jersey update, validation and persistence across restart", database -> {
                database.write(db -> { RosterService.updateNumber(db,json("{\"playerId\":642715,\"number\":-1}")); return null; });
                check(database.read(db -> Sql.number(db,"SELECT JerseyNumber FROM SFGiants WHERE PlayerID=642715")) == -1,"No-number sentinel");
                try {
                    database.write(db -> { RosterService.updateNumber(db,json("{\"playerId\":642715,\"number\":100}")); return null; });
                    throw new AssertionError("Invalid number accepted");
                } catch (IllegalArgumentException expected) { /* expected */ }
                database.initialize(root);
                check(database.read(db -> Sql.number(db,"SELECT JerseyNumber FROM SFGiants WHERE PlayerID=642715")) == -1,"Edit lost on restart");
            });
            test("Position insertion and deletion maintain rankings and catalog identity", database -> {
                List<Integer> before = database.read(db -> ChartRepository.order(db,"RP"));
                move(database,"{\"playerId\":699060,\"target\":\"depth\",\"position\":\"RP\",\"depthRank\":2}");
                List<Integer> expected = new ArrayList<>(before);
                expected.add(1,699060);
                check(database.read(db -> ChartRepository.order(db,"RP")).equals(expected),"Wrong insertion order");
                check(database.read(db -> Sql.number(db,"SELECT DepthRank FROM SFDepth WHERE PlayerID=699060 AND PositionCode='RP'"))==2,"Wrong depth rank");
                database.write(db -> { ChartRepository.removePosition(db,699060,"RP"); return null; });
                check(database.read(db -> ChartRepository.order(db,"RP")).equals(before),"Original ranks not restored");
                check(database.read(db -> Sql.number(db,"SELECT count(*) FROM SFGiants WHERE PlayerID=699060")) == 0,"Orphan depth membership");
                check(database.read(db -> Sql.number(db,"SELECT count(*) FROM AllPlayers WHERE PlayerID=699060")) == 1,"Global player removed");
            });
            test("Duplicate assignments and invalid or stale ranks leave data unchanged", database -> {
                String before = database.read(db -> ChartRepository.snapshot(db,TODAY)).toString();
                rejected(database,"{\"playerId\":642715,\"target\":\"depth\",\"position\":\"SS\"}");
                rejected(database,"{\"playerId\":699060,\"target\":\"depth\",\"position\":\"RP\",\"depthRank\":0}");
                rejected(database,"{\"playerId\":699060,\"target\":\"depth\",\"position\":\"RP\",\"depthRank\":999}");
                rejected(database,"{\"playerId\":699060,\"target\":\"depth\",\"position\":\"RP\",\"depthRank\":1,\"expectedOrder\":[]}");
                check(before.equals(database.read(db -> ChartRepository.snapshot(db,TODAY)).toString()),"Invalid insertion changed data");
            });
            test("Reorder swaps ranks safely and compacts to 1..n", database -> database.write(db -> {
                List<Integer> before = ChartRepository.order(db,"LF");
                List<Integer> after = new ArrayList<>(before);
                Collections.reverse(after);
                ChartRepository.reorder(db,"LF",after,before);
                check(ChartRepository.order(db,"LF").equals(after),"Wrong order");
                List<Map<String,Object>> ranks = Sql.rows(db,"SELECT DepthRank FROM SFDepth WHERE PositionCode='LF' ORDER BY DepthRank");
                for (int i=0;i<ranks.size();i++) check(((Number)ranks.get(i).get("DepthRank")).intValue()==i+1,"Rank gap");
                return null;
            }));
            test("Stale order and duplicate IDs are rejected", database -> database.write(db -> {
                List<Integer> ids=ChartRepository.order(db,"LF");
                try { ChartRepository.reorder(db,"LF",ids,List.of()); throw new AssertionError("Stale order accepted"); }
                catch (ChartRepository.Conflict expected) { /* expected */ }
                List<Integer> bad=new ArrayList<>(ids); bad.set(0,bad.get(1));
                try { ChartRepository.reorder(db,"LF",bad,ids); throw new AssertionError("Duplicate accepted"); }
                catch (IllegalArgumentException expected) { /* expected */ }
                return null;
            }));
            test("26-man and 40-man overflow roll back the entire addition", database -> {
                fill(database,26,40);
                rejected(database,"{\"playerId\":671096,\"target\":\"active\",\"position\":\"SP\"}","27/26 active");
                rejected(database,"{\"playerId\":671096,\"target\":\"reserve\",\"position\":\"SP\"}","41/40 total");
                check(database.read(db -> Sql.number(db,"SELECT count(*) FROM SFGiants WHERE PlayerID=671096"))==0,"Partial addition remained");
                check(database.read(db -> Sql.number(db,"SELECT count(*) FROM SFDepth WHERE PlayerID=671096"))==0,"Partial position remained");
            });
            test("Corresponding DFA frees space, keeps catalog identity and preserves insertion rank", database -> {
                fill(database,26,40);
                rejected(database,"{\"playerId\":671096,\"target\":\"active\",\"position\":\"SS\",\"depthRank\":2}","27/26 active");
                List<Integer> expected = new ArrayList<>(database.read(db -> ChartRepository.order(db,"SS")));
                expected.add(1,671096);
                expected.remove(Integer.valueOf(642715));
                move(database,"{\"playerId\":671096,\"target\":\"active\",\"position\":\"SS\",\"depthRank\":2,\"moves\":[{\"playerId\":642715,\"action\":\"DFA\"}]}");
                check(database.read(db -> ChartRepository.order(db,"SS")).equals(expected),"Wrong order after DFA");
                check(database.read(db -> Sql.number(db,"SELECT count(*) FROM SFDepth WHERE PlayerID=642715"))==0,"DFA depth retained");
                check(database.read(db -> Sql.number(db,"SELECT count(*) FROM AllPlayers WHERE PlayerID=642715"))==1,"DFA global identity lost");
            });
            test("Failed main move rolls back corresponding DFA", database -> {
                String before=database.read(db -> ChartRepository.snapshot(db,TODAY)).toString();
                rejected(database,"{\"playerId\":699060,\"target\":\"active\",\"position\":\"INVALID\",\"moves\":[{\"playerId\":642715,\"action\":\"DFA\"}]}");
                check(before.equals(database.read(db -> ChartRepository.snapshot(db,TODAY)).toString()),"Paired move partially committed");
            });
            test("Two corresponding moves resolve separate 26-man and 40-man shortages atomically", database -> {
                fill(database,26,40);
                String before = database.read(db -> ChartRepository.snapshot(db,TODAY)).toString();
                rejected(database,"{\"playerId\":671096,\"target\":\"active\",\"position\":\"SP\",\"moves\":[{\"playerId\":642715,\"action\":\"option\"}]}","41/40 total");
                rejected(database,"{\"playerId\":671096,\"target\":\"active\",\"position\":\"SP\",\"moves\":[{\"playerId\":642715,\"action\":\"option\"},{\"playerId\":642715,\"action\":\"DFA\"}]}","different corresponding player");
                check(before.equals(database.read(db -> ChartRepository.snapshot(db,TODAY)).toString()),"Incomplete paired moves changed roster");
                move(database,"{\"playerId\":671096,\"target\":\"active\",\"position\":\"SP\",\"moves\":[{\"playerId\":642715,\"action\":\"option\"},{\"playerId\":814154,\"action\":\"DFA\"}]}");
                var players = database.read(db -> ChartRepository.players(db,TODAY));
                check(players.stream().filter(p -> Sql.flag(p,"On26")).count()==26,"Active count");
                check(players.stream().filter(p -> RosterService.countsToward40(p,TODAY)).count()==40,"40-man count");
            });
            test("Option can promote a healthy 40-man reserve", database -> {
                move(database,"{\"playerId\":642715,\"target\":\"reserve\",\"moves\":[{\"playerId\":814154,\"action\":\"active\"}]}");
                check(database.read(db -> Sql.number(db,"SELECT On26 FROM SFGiants WHERE PlayerID=814154"))==1,"Replacement not promoted");
            });
            test("Current inactive interval masks flags but keeps rankings", database -> {
                List<Integer> before=database.read(db -> ChartRepository.order(db,"SS"));
                move(database,"{\"playerId\":642715,\"target\":\"IL10\",\"date\":\"2026-12-01\",\"description\":\"Ankle sprain\"}");
                Map<String,Object> player=database.read(db -> ChartRepository.player(db,642715,TODAY));
                check(!Sql.flag(player,"On26") && Sql.flag(player,"On40") && Sql.flag(player,"IL10"),"Inactive flags");
                check(before.equals(database.read(db -> ChartRepository.order(db,"SS"))),"Inactive rank changed");
                check(database.read(db -> Sql.number(db,"SELECT count(*) FROM Inactive WHERE PlayerID=642715 AND StartDate='2026-12-01' AND EndDate='2027-11-02'"))==1,"Wrong default end date");
                Map<String,Object> expired=database.read(db -> ChartRepository.player(db,642715,LocalDate.of(2027,11,2)));
                check(!Sql.flag(expired,"IL10") && !Sql.flag(expired,"On26"),"Expiry auto-promoted player");
            });
            test("Projected IL60 visibility, start/end boundaries and offseason 40-man capacity", database -> {
                database.write(db -> Sql.update(db, PLANNED_PATERNITY));
                database.read(db -> {
                    check(Sql.flag(ChartRepository.player(db,806185,TODAY),"IL60"),"Planned IL60 missing");
                    check(!Sql.flag(ChartRepository.player(db,806185,TODAY),"On40"),"Planned IL60 membership");
                    check(Sql.flag(ChartRepository.player(db,806185,LocalDate.of(2027,3,25)),"IL60"),"IL start excluded");
                    check(!Sql.flag(ChartRepository.player(db,806185,LocalDate.of(2027,11,2)),"IL60"),"IL end not exclusive");
                    // Other placement types appear on their start date and end on their end date.
                    check(!Sql.flag(ChartRepository.player(db,642715,LocalDate.of(2027,1,9)),"Paternity"),"Future placement shown early");
                    check(Sql.flag(ChartRepository.player(db,642715,LocalDate.of(2027,1,10)),"Paternity"),"Start date excluded");
                    check(!Sql.flag(ChartRepository.player(db,642715,LocalDate.of(2027,1,13)),"Paternity"),"End date not exclusive");
                    // Planned IL60 players still use 40-man spots on March 24, 2027, and stop on March 25;
                    // the displayed membership and the IL60 list are the same on both days.
                    List<LocalDate> dates = List.of(LocalDate.of(2027,3,24), LocalDate.of(2027,3,25));
                    long[] members = new long[2], il60 = new long[2], counted = new long[2];
                    for (int i = 0; i < 2; i++) {
                        LocalDate date = dates.get(i);
                        var roster = ChartRepository.players(db,date);
                        members[i] = roster.stream().filter(p -> Sql.flag(p,"On40")).count();
                        il60[i] = roster.stream().filter(p -> Sql.flag(p,"IL60")).count();
                        counted[i] = roster.stream().filter(p -> RosterService.countsToward40(p,date)).count();
                    }
                    check(members[0]==members[1],"Projected roster membership changed");
                    check(il60[0]==4 && il60[1]==4,"Projected IL60 changed");
                    check(counted[0]==members[0]+il60[0],"IL60 not counted before March 25");
                    check(counted[1]==members[1],"IL60 still counted on March 25");
                    return null;
                });
                fill(database,0,40);
                rejected(database,"{\"playerId\":671096,\"target\":\"reserve\",\"position\":\"SP\",\"moves\":[{\"playerId\":814154,\"action\":\"IL60\",\"date\":\"2026-12-01\",\"description\":\"Injury\"}]}","41/40 total");
                move(database,"{\"playerId\":671096,\"target\":\"reserve\",\"position\":\"SP\",\"moves\":[{\"playerId\":806185,\"action\":\"DFA\"}]}");
            });
            test("New placement date limits and projected Restricted edit and activation", database -> {
                rejected(database,"{\"playerId\":642715,\"target\":\"IL10\",\"date\":\"2026-11-27\",\"description\":\"Ankle\"}");
                rejected(database,"{\"playerId\":642715,\"target\":\"IL60\",\"date\":\"2026-12-05\",\"description\":\"Ankle\"}");
                move(database,"{\"playerId\":642715,\"target\":\"IL10\",\"date\":\"2026-11-28\",\"description\":\"Ankle\"}");
                move(database,"{\"playerId\":664056,\"target\":\"Restricted\",\"date\":\"2026-12-04\",\"description\":\"Personal matter\"}");
                check(Sql.flag(database.read(db -> ChartRepository.player(db,664056,TODAY)),"Restricted"),"Projected Restricted not visible");
                database.write(db -> { RosterService.updateInactiveStart(db,json("{\"playerId\":664056,\"date\":\"2027-03-25\",\"description\":\"Personal matter\"}"),TODAY); return null; });
                move(database,"{\"playerId\":664056,\"target\":\"reserve\",\"date\":\"2027-04-01\"}");
                var player = database.read(db -> ChartRepository.player(db,664056,TODAY));
                check(!Sql.flag(player,"Restricted") && Sql.flag(player,"On40"),"Projected reinstatement not applied");
                check(database.read(db -> Sql.number(db,"SELECT count(*) FROM Inactive WHERE PlayerID=664056 AND StartDate='2027-03-25' AND EndDate='2027-04-01' AND EndEvent='Reinstated to 40-man Roster'"))==1,"Projected history not closed correctly");
            });
            test("7-day transfer closes old interval and uses new description", database -> {
                move(database,"{\"playerId\":642715,\"target\":\"IL7\",\"date\":\"2026-12-01\",\"description\":\"Concussion\"}");
                move(database,"{\"playerId\":642715,\"target\":\"IL60\",\"date\":\"2026-12-01\",\"description\":\"Shoulder surgery\"}");
                check(database.read(db -> Sql.number(db,"SELECT count(*) FROM Inactive WHERE PlayerID=642715 AND Type='IL60' AND Description='Shoulder surgery'"))==1,"Description retained concussion");
                check(!Sql.flag(database.read(db -> ChartRepository.player(db,642715,TODAY)),"On40"),"IL60 consumes spot");
            });
            test("Return from inactive closes history and restores chosen roster", database -> {
                move(database,"{\"playerId\":642715,\"target\":\"IL7\",\"date\":\"2026-11-30\",\"description\":\"Concussion\"}");
                rejected(database,"{\"playerId\":642715,\"target\":\"active\"}");
                rejected(database,"{\"playerId\":642715,\"target\":\"active\",\"date\":\"2026-11-29\"}");
                rejected(database,"{\"playerId\":642715,\"target\":\"active\",\"date\":\"2026-12-02\"}");
                move(database,"{\"playerId\":642715,\"target\":\"active\",\"date\":\"2026-12-01\"}");
                check(Sql.flag(database.read(db -> ChartRepository.player(db,642715,TODAY)),"On26"),"Not reinstated");
                check(database.read(db -> Sql.number(db,"SELECT count(*) FROM Inactive WHERE PlayerID=642715 AND EndDate='2026-12-01' AND EndEvent='Reinstated to 26-man Roster'"))==1,"History missing");
            });
            test("In-season paired IL move defaults to November 2 of the same year", database -> {
                LocalDate summer = LocalDate.of(2027,7,1);
                database.write(db -> {
                    RosterService.change(db,json("{\"playerId\":699060,\"target\":\"active\",\"position\":\"RP\",\"moves\":[{\"playerId\":642715,\"action\":\"IL10\",\"date\":\"2027-07-01\",\"description\":\"Ankle sprain\"}]}"),summer);
                    check(Sql.number(db,"SELECT count(*) FROM Inactive WHERE PlayerID=642715 AND StartDate='2027-07-01' AND EndDate='2027-11-02'")==1,"Wrong seasonal default in paired move");
                    return null;
                });
            });
            test("Inactive validation: date, overlap, player type and nonblank description", database -> {
                rejected(database,"{\"playerId\":657277,\"target\":\"IL10\",\"date\":\"2026-12-01\",\"endDate\":\"2026-12-20\",\"description\":\"Sore arm\"}","15-day");
                rejected(database,"{\"playerId\":642715,\"target\":\"IL15\",\"date\":\"2026-12-01\",\"endDate\":\"2026-12-20\",\"description\":\"Sore arm\"}","10-day");
                rejected(database,"{\"playerId\":642715,\"target\":\"Paternity\",\"endDate\":\"2026-12-04\"}");
                rejected(database,"{\"playerId\":806185,\"target\":\"IL60\",\"date\":\"2026-12-01\",\"endDate\":\"2027-04-01\",\"description\":\"Surgery\"}");
                for (String type : List.of("IL7","IL10","IL60","Paternity","Restricted")) {
                    rejected(database,"{\"playerId\":642715,\"target\":\""+type+"\",\"date\":\"2026-12-01\",\"description\":\"  \\t  \"}","description");
                }
                rejected(database,"{\"playerId\":657277,\"target\":\"IL15\",\"date\":\"2026-12-01\"}","description");
                // A planned January placement blocks a new stint whose dates run into it.
                database.write(db -> Sql.update(db, PLANNED_PATERNITY));
                rejected(database,"{\"playerId\":642715,\"target\":\"IL10\",\"date\":\"2026-12-01\",\"description\":\"Hamstring\"}","overlap");
                database.write(db -> Sql.update(db, "DELETE FROM Inactive WHERE PlayerID=642715 AND StartDate='2027-01-10'"));
                move(database,"{\"playerId\":642715,\"target\":\"Paternity\",\"date\":\"2026-12-01\",\"description\":\"Paternity\"}");
                check(Sql.flag(database.read(db -> ChartRepository.player(db,642715,TODAY)),"On40"),"Paternity removed 40-man");
                move(database,"{\"playerId\":664056,\"target\":\"Restricted\",\"date\":\"2026-12-01\",\"description\":\"Personal matter\"}");
                check(!Sql.flag(database.read(db -> ChartRepository.player(db,664056,TODAY)),"On40"),"Restricted consumes 40-man");
                check(database.read(db -> Sql.number(db,"SELECT count(*) FROM Inactive WHERE PlayerID=664056 AND Description='Personal matter' AND EndEvent='TBD'"))==1,"Restricted description or EndEvent not preserved");
            });
            test("Inactive date and description edits preserve ranks and roster membership", database -> {
                database.write(db -> {
                    List<Map<String,Object>> before = Sql.rows(db,"SELECT * FROM Inactive ORDER BY EntryID");
                    var ranks = Sql.rows(db,"SELECT * FROM SFDepth ORDER BY PlayerID,PositionCode");
                    var roster = Sql.rows(db,"SELECT * FROM SFGiants ORDER BY PlayerID");
                    RosterService.updateInactiveStart(db,json("{\"playerId\":806185,\"date\":\"2027-03-26\",\"description\":\"Elbow rehabilitation\"}"),TODAY);
                    var edited = before.stream().filter(row -> ((Number)row.get("EntryID")).intValue()==58).findFirst().orElseThrow();
                    edited.put("StartDate","2027-03-26");
                    edited.put("Description","Elbow rehabilitation");
                    check(before.equals(Sql.rows(db,"SELECT * FROM Inactive ORDER BY EntryID")),"Unexpected inactive change");
                    check(ranks.equals(Sql.rows(db,"SELECT * FROM SFDepth ORDER BY PlayerID,PositionCode")),"Ranks changed");
                    check(roster.equals(Sql.rows(db,"SELECT * FROM SFGiants ORDER BY PlayerID")),"Roster changed");
                    for (String invalid : List.of("2027-11-02", "2027-03-24")) {
                        try {
                            RosterService.updateInactiveStart(db,json("{\"playerId\":806185,\"date\":\""+invalid+"\"}"),TODAY);
                            throw new AssertionError("Invalid start date accepted");
                        } catch (IllegalArgumentException expected) { /* expected */ }
                    }
                    try {
                        RosterService.updateInactiveStart(db,json("{\"playerId\":806185,\"date\":\"2027-03-26\",\"description\":\"\"}"),TODAY);
                        throw new AssertionError("Blank injury description accepted");
                    } catch (IllegalArgumentException expected) { /* expected */ }
                    return null;
                });
                move(database,"{\"playerId\":806185,\"target\":\"reserve\",\"date\":\"2027-03-26\"}");
                check(!Sql.flag(database.read(db -> ChartRepository.player(db,806185,TODAY)),"IL60"),"Edited placement cannot be closed");
            });
            test("Roster transitions enforce short IL, IL60, reserve and MiLB destinations", database -> {
                move(database,"{\"playerId\":642715,\"target\":\"IL7\",\"date\":\"2026-12-01\",\"description\":\"Concussion\"}");
                rejected(database,"{\"playerId\":642715,\"target\":\"Paternity\",\"date\":\"2026-12-01\"}");
                move(database,"{\"playerId\":642715,\"target\":\"IL10\",\"date\":\"2026-12-01\",\"description\":\"Ankle\"}");
                check(Sql.flag(database.read(db -> ChartRepository.player(db,642715,TODAY)),"IL10"),"IL7 to IL10 transfer failed");
                rejected(database,"{\"playerId\":642715,\"target\":\"IL7\",\"date\":\"2026-12-01\"}");
                move(database,"{\"playerId\":642715,\"target\":\"IL60\",\"date\":\"2026-12-01\",\"description\":\"Ankle\"}");
                rejected(database,"{\"playerId\":642715,\"target\":\"IL7\",\"date\":\"2026-12-01\"}");
                move(database,"{\"playerId\":642715,\"target\":\"Restricted\",\"date\":\"2026-12-01\",\"description\":\"Personal matter\"}");
                rejected(database,"{\"playerId\":814154,\"target\":\"IL10\",\"date\":\"2026-12-01\",\"description\":\"Ankle\"}");
                rejected(database,"{\"playerId\":814154,\"target\":\"reserve\"}");
                move(database,"{\"playerId\":699060,\"target\":\"depth\",\"position\":\"RP\"}");
                rejected(database,"{\"playerId\":699060,\"target\":\"IL15\",\"date\":\"2026-12-01\",\"description\":\"Arm\"}");
                move(database,"{\"playerId\":699060,\"target\":\"IL60\",\"date\":\"2026-12-01\",\"description\":\"Arm\"}");
                check(Sql.flag(database.read(db -> ChartRepository.player(db,699060,TODAY)),"IL60"),"MiLB IL60 not applied");
                move(database,"{\"playerId\":657277,\"target\":\"IL7\",\"date\":\"2026-12-01\",\"description\":\"Concussion\"}");
                rejected(database,"{\"playerId\":657277,\"target\":\"IL10\",\"date\":\"2026-12-01\",\"description\":\"Arm\"}");
                move(database,"{\"playerId\":657277,\"target\":\"IL15\",\"date\":\"2026-12-01\",\"description\":\"Arm\"}");
                check(Sql.flag(database.read(db -> ChartRepository.player(db,657277,TODAY)),"IL15"),"IL7 to IL15 transfer failed");
            });
            test("Name search handles apostrophes and SQL-like input safely", database -> database.read(db -> {
                check(!ChartRepository.candidates(db,"all","Adames","SS",TODAY).isEmpty(),"Name search");
                check(ChartRepository.candidates(db,"all","' OR 1=1 --","SS",TODAY).isEmpty(),"Unsafe search");
                check(ChartRepository.candidates(db,"all","A","SS",TODAY).isEmpty(),"Short catalog search");
                return null;
            }));
            test("Database constraints reject NULL and invalid foreign keys", database -> database.write(db -> {
                try { Sql.update(db,"UPDATE SFGiants SET JerseyNumber=NULL WHERE PlayerID=642715"); throw new AssertionError("NULL allowed"); }
                catch (SQLException expected) { /* expected */ }
                try { Sql.update(db,"INSERT INTO SFDepth VALUES (999999999,'SS',99)"); throw new AssertionError("FK allowed"); }
                catch (SQLException expected) { /* expected */ }
                return null;
            }));
            test("Generated SQL recreates the same five tables and records", database -> {
                Path sql=temporary.resolve("initialize_data.sql");
                CsvData.generateSql(root.resolve("data"),sql);
                Database copy=new Database(temporary.resolve("sql-copy.db"));
                try (Connection db=copy.connect(); Statement statement=db.createStatement()) {
                    Database.runSchema(db,root.resolve("db/create_schema.sql"));
                    for (String line:Files.readAllLines(sql)) if (!line.startsWith("--") && !line.isBlank()) statement.execute(line);
                    for (String table:CsvData.COLUMNS.keySet()) {
                        check(Sql.rows(db,"SELECT * FROM "+table).equals(database.read(source -> Sql.rows(source,"SELECT * FROM "+table))),table+" seed differs");
                    }
                }
            });
            test("CSV parser handles BOM, multiline text and escaped quotes", database -> {
                Path csv=temporary.resolve("parser.csv");
                Files.writeString(csv,"\ufeffA,B\r\n1,\"two, \"\"quoted\"\"\nlines\"\r\n");
                check(CsvData.read(csv).get(1).get(1).equals("two, \"quoted\"\nlines"),"CSV quoting");
            });
            test("Startup failures preserve existing data and permit retry", database -> {
                Path badRoot=temporary.resolve("bad-project");
                Files.createDirectories(badRoot.resolve("db"));
                Files.createDirectories(badRoot.resolve("data"));
                Files.copy(root.resolve("db/create_schema.sql"),badRoot.resolve("db/create_schema.sql"));
                Path file=temporary.resolve("failed.db");
                try { new Database(file).initialize(badRoot); throw new AssertionError("Missing input accepted"); }
                catch (java.io.IOException expected) { /* expected */ }
                check(!Files.exists(file),"Failed DB left behind");
                new Database(file).initialize(root);
                Path legacy=temporary.resolve("legacy.db"); Files.writeString(legacy,"existing data");
                try { new Database(legacy).initialize(root); throw new AssertionError("Invalid DB accepted"); }
                catch (Exception expected) { /* expected */ }
                check(Files.readString(legacy).equals("existing data"),"Existing data overwritten");
            });
            test("Real HTTP server serves UI, CRUD and validation errors", ProjectTests::http);
            System.out.println("\n"+passed+" integration tests passed.");
        } finally {
            try (var paths=Files.walk(temporary)) {
                for (Path path:paths.sorted(Comparator.reverseOrder()).toList()) Files.delete(path);
            }
        }
    }

    private static void http(Database database) throws Exception {
        Clock clock=Clock.fixed(TODAY.atStartOfDay(ZoneOffset.UTC).toInstant(),ZoneOffset.UTC);
        try (WebServer server=new WebServer(database,root,0,clock)) {
            server.start();
            String base="http://127.0.0.1:"+server.port();
            HttpClient client=HttpClient.newHttpClient();
            for (String path:List.of("/","/style.css","/js/events.js","/api/data","/present.html","/presentation.css","/js/slides.js","/js/presentation.js")) {
                check(client.send(HttpRequest.newBuilder(URI.create(base+path)).GET().build(),HttpResponse.BodyHandlers.ofString()).statusCode()==200,"GET "+path);
            }
            // The presentation's live table summary: five tables, 15+ rows each, every column NOT NULL, no NULLs stored.
            HttpResponse<String> stats=client.send(HttpRequest.newBuilder(URI.create(base+"/api/stats")).GET().build(),HttpResponse.BodyHandlers.ofString());
            check(stats.statusCode()==200,"GET /api/stats");
            JsonArray tables=JsonParser.parseString(stats.body()).getAsJsonArray();
            check(tables.size()==5,"Stats table count");
            for (JsonElement table:tables) {
                JsonObject t=table.getAsJsonObject();
                check(t.get("Rows").getAsInt()>=15,t.get("Table").getAsString()+" rows");
                check(t.get("NotNullColumns").getAsInt()==t.get("Columns").getAsInt(),t.get("Table").getAsString()+" nullable column");
                check(t.get("NullValues").getAsInt()==0,t.get("Table").getAsString()+" NULL values");
            }
            check(stats.body().contains("PositionCode → Positions.PositionCode"),"Stats foreign keys");
            check(post(client,base,"/api/number","{\"playerId\":642715,\"number\":-1}")==200,"HTTP update");
            check(post(client,base,"/api/inactive-start","{\"playerId\":806185,\"date\":\"2027-03-26\"}")==200,"HTTP inactive start update");
            check(post(client,base,"/api/inactive-start","{\"playerId\":642715,\"date\":\"2026-12-01\"}")==400,"HTTP edit on active player");
            check(post(client,base,"/api/roster","{\"playerId\":699060,\"target\":\"depth\",\"position\":\"RP\"}")==200,"HTTP add");
            check(post(client,base,"/api/remove","{\"playerId\":699060,\"position\":\"RP\"}")==200,"HTTP delete");
            check(post(client,base,"/api/number","{\"playerId\":642715,\"number\":null}")==400,"HTTP invalid number");
            check(post(client,base,"/api/reorder","{\"position\":\"LF\",\"ids\":[],\"expected\":[]}")==409,"HTTP stale order");
            check(client.send(HttpRequest.newBuilder(URI.create(base+"/db/giants.db")).GET().build(),HttpResponse.BodyHandlers.ofString()).statusCode()==404,"DB downloadable");
            check(post(client,base,"/api/number","{\"playerId\":642715,\"number\":-1}","https://evil.example")==400,"Local cross-site change");
            check(post(client,base,"/api/number","{\"playerId\":642715,\"number\":-1}","https://127.0.0.1:"+server.port())==400,"Local https origin");
        }
        // The hosted copy (--public) accepts its own address over https, and still refuses other sites.
        try (WebServer hosted=new WebServer(database,root,"127.0.0.1",0,clock,true)) {
            hosted.start();
            String base="http://127.0.0.1:"+hosted.port();
            HttpClient client=HttpClient.newHttpClient();
            check(post(client,base,"/api/number","{\"playerId\":642715,\"number\":-1}","https://127.0.0.1:"+hosted.port())==200,"Hosted same-origin change");
            check(post(client,base,"/api/number","{\"playerId\":642715,\"number\":-1}","https://evil.example")==400,"Hosted cross-site change");
            check(post(client,base,"/api/number","{\"playerId\":642715,\"number\":-1}")==200,"Hosted change without Origin");
        }
    }

    private static int post(HttpClient client,String base,String path,String body) throws Exception {
        return client.send(HttpRequest.newBuilder(URI.create(base+path)).header("Content-Type","application/json")
            .POST(HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString()).statusCode();
    }

    private static int post(HttpClient client,String base,String path,String body,String origin) throws Exception {
        return client.send(HttpRequest.newBuilder(URI.create(base+path)).header("Content-Type","application/json").header("Origin",origin)
            .POST(HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString()).statusCode();
    }
}
