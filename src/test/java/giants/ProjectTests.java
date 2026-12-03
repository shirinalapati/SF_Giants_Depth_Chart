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
        boolean rejected = false;
        try { move(database, text); } catch (IllegalArgumentException expected) { rejected = true; }
        check(rejected, "Invalid roster move was accepted");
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
                Map<String, Integer> expected = Map.of("AllPlayers",7869,"Positions",15,"SFGiants",39,"SFDepth",54,"Inactive",61);
                for (String table : CsvData.COLUMNS.keySet()) {
                    check(Sql.number(db, "SELECT count(*) FROM " + table) == expected.get(table), table + " row count");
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
                move(database,"{\"playerId\":699060,\"target\":\"active\",\"position\":\"RP\"}");
                rejected(database,"{\"playerId\":671096,\"target\":\"active\",\"position\":\"SP\"}");
                rejected(database,"{\"playerId\":671096,\"target\":\"reserve\",\"position\":\"SP\"}");
                check(database.read(db -> Sql.number(db,"SELECT count(*) FROM SFGiants WHERE PlayerID=671096"))==0,"Partial addition remained");
            });
            test("Corresponding DFA frees space, keeps catalog identity and preserves insertion rank", database -> {
                move(database,"{\"playerId\":699060,\"target\":\"active\",\"position\":\"RP\"}");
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
                move(database,"{\"playerId\":699060,\"target\":\"active\",\"position\":\"RP\"}");
                String before = database.read(db -> ChartRepository.snapshot(db,TODAY)).toString();
                rejected(database,"{\"playerId\":671096,\"target\":\"active\",\"position\":\"SP\",\"moves\":[{\"playerId\":642715,\"action\":\"option\"}]}");
                rejected(database,"{\"playerId\":671096,\"target\":\"active\",\"position\":\"SP\",\"moves\":[{\"playerId\":642715,\"action\":\"option\"},{\"playerId\":642715,\"action\":\"DFA\"}]}");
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
            test("Projected IL60 visibility, exclusive end and offseason 40-man capacity", database -> {
                database.read(db -> {
                    check(Sql.flag(ChartRepository.player(db,806185,TODAY),"IL60"),"Planned IL60 missing");
                    check(!Sql.flag(ChartRepository.player(db,806185,TODAY),"On40"),"Planned IL60 membership");
                    check(Sql.flag(ChartRepository.player(db,806185,LocalDate.of(2027,3,25)),"IL60"),"IL start excluded");
                    check(!Sql.flag(ChartRepository.player(db,806185,LocalDate.of(2027,11,2)),"IL60"),"IL end not exclusive");
                    for (LocalDate date : List.of(LocalDate.of(2027,3,24), LocalDate.of(2027,3,25))) {
                        var roster = ChartRepository.players(db,date);
                        long count = roster.stream().filter(p -> RosterService.countsToward40(p,date)).count();
                        check(count==(date.getDayOfMonth()==24 ? 39 : 35),"Wrong season-aware roster count");
                        check(roster.stream().filter(p -> Sql.flag(p,"On40")).count()==35,"Projected roster membership changed");
                        check(roster.stream().filter(p -> Sql.flag(p,"IL60")).count()==4,"Projected IL60 changed");
                    }
                    return null;
                });
                move(database,"{\"playerId\":699060,\"target\":\"reserve\",\"position\":\"RP\"}");
                rejected(database,"{\"playerId\":671096,\"target\":\"reserve\",\"position\":\"SP\",\"moves\":[{\"playerId\":814154,\"action\":\"IL60\",\"date\":\"2026-12-01\",\"description\":\"Injury\"}]}");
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
                rejected(database,"{\"playerId\":657277,\"target\":\"IL10\",\"date\":\"2026-12-01\",\"endDate\":\"2026-12-20\",\"description\":\"Sore arm\"}");
                rejected(database,"{\"playerId\":642715,\"target\":\"IL15\",\"date\":\"2026-12-01\",\"endDate\":\"2026-12-20\",\"description\":\"Sore arm\"}");
                rejected(database,"{\"playerId\":642715,\"target\":\"Paternity\",\"endDate\":\"2026-12-04\"}");
                rejected(database,"{\"playerId\":806185,\"target\":\"IL60\",\"date\":\"2026-12-01\",\"endDate\":\"2027-04-01\",\"description\":\"Surgery\"}");
                for (String type : List.of("IL7","IL10","IL60","Paternity","Restricted")) {
                    rejected(database,"{\"playerId\":642715,\"target\":\""+type+"\",\"date\":\"2026-12-01\",\"description\":\"  \\t  \"}");
                }
                rejected(database,"{\"playerId\":657277,\"target\":\"IL15\",\"date\":\"2026-12-01\"}");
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
            for (String path:List.of("/","/style.css","/js/events.js","/api/data")) {
                check(client.send(HttpRequest.newBuilder(URI.create(base+path)).GET().build(),HttpResponse.BodyHandlers.ofString()).statusCode()==200,"GET "+path);
            }
            check(post(client,base,"/api/number","{\"playerId\":642715,\"number\":-1}")==200,"HTTP update");
            check(post(client,base,"/api/inactive-start","{\"playerId\":806185,\"date\":\"2027-03-26\"}")==200,"HTTP inactive start update");
            check(post(client,base,"/api/inactive-start","{\"playerId\":642715,\"date\":\"2026-12-01\"}")==400,"HTTP edit on active player");
            check(post(client,base,"/api/roster","{\"playerId\":699060,\"target\":\"depth\",\"position\":\"RP\"}")==200,"HTTP add");
            check(post(client,base,"/api/remove","{\"playerId\":699060,\"position\":\"RP\"}")==200,"HTTP delete");
            check(post(client,base,"/api/number","{\"playerId\":642715,\"number\":null}")==400,"HTTP invalid number");
            check(post(client,base,"/api/reorder","{\"position\":\"LF\",\"ids\":[],\"expected\":[]}")==409,"HTTP stale order");
            check(client.send(HttpRequest.newBuilder(URI.create(base+"/db/giants.db")).GET().build(),HttpResponse.BodyHandlers.ofString()).statusCode()==404,"DB downloadable");
        }
    }

    private static int post(HttpClient client,String base,String path,String body) throws Exception {
        return client.send(HttpRequest.newBuilder(URI.create(base+path)).header("Content-Type","application/json")
            .POST(HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString()).statusCode();
    }
}
