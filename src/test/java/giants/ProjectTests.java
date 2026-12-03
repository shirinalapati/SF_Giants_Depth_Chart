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
            test("Restart preserves edits instead of reseeding", database -> {
                database.write(db -> { Sql.update(db,"UPDATE SFGiants SET JerseyNumber=99 WHERE PlayerID=642715"); return null; });
                database.initialize(root);
                check(database.read(db -> Sql.number(db,"SELECT JerseyNumber FROM SFGiants WHERE PlayerID=642715")) == 99,"Edit lost");
            });
            test("Blank jersey uses -1 and rejects out-of-range values", database -> {
                database.write(db -> { RosterService.updateNumber(db,json("{\"playerId\":642715,\"number\":-1}")); return null; });
                check(database.read(db -> Sql.number(db,"SELECT JerseyNumber FROM SFGiants WHERE PlayerID=642715")) == -1,"No-number sentinel");
                try {
                    database.write(db -> { RosterService.updateNumber(db,json("{\"playerId\":642715,\"number\":100}")); return null; });
                    throw new AssertionError("Invalid number accepted");
                } catch (IllegalArgumentException expected) { /* expected */ }
            });
            test("Position-only addition and deletion preserve AllPlayers", database -> {
                move(database,"{\"playerId\":699060,\"target\":\"depth\",\"position\":\"RP\"}");
                database.write(db -> { ChartRepository.removePosition(db,699060,"RP"); return null; });
                check(database.read(db -> Sql.number(db,"SELECT count(*) FROM SFGiants WHERE PlayerID=699060")) == 0,"Orphan depth membership");
                check(database.read(db -> Sql.number(db,"SELECT count(*) FROM AllPlayers WHERE PlayerID=699060")) == 1,"Global player removed");
            });
            test("Duplicate position is rejected without changing ranks", database -> {
                String before = database.read(db -> ChartRepository.snapshot(db,TODAY)).toString();
                rejected(database,"{\"playerId\":642715,\"target\":\"depth\",\"position\":\"SS\"}");
                check(before.equals(database.read(db -> ChartRepository.snapshot(db,TODAY)).toString()),"Duplicate changed data");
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
            test("26-man overflow rolls back the entire addition", database -> {
                move(database,"{\"playerId\":699060,\"target\":\"active\",\"position\":\"RP\"}");
                rejected(database,"{\"playerId\":671096,\"target\":\"active\",\"position\":\"SP\"}");
                check(database.read(db -> Sql.number(db,"SELECT count(*) FROM SFGiants WHERE PlayerID=671096"))==0,"Partial addition remained");
            });
            test("40-man overflow rejects reserve addition", database -> {
                move(database,"{\"playerId\":699060,\"target\":\"reserve\",\"position\":\"RP\"}");
                rejected(database,"{\"playerId\":671096,\"target\":\"reserve\",\"position\":\"SP\"}");
            });
            test("DFA corresponding move frees space and keeps catalog identity", database -> {
                move(database,"{\"playerId\":699060,\"target\":\"active\",\"position\":\"RP\"}");
                move(database,"{\"playerId\":671096,\"target\":\"active\",\"position\":\"SP\",\"moves\":[{\"playerId\":642715,\"action\":\"DFA\"}]}");
                check(database.read(db -> Sql.number(db,"SELECT count(*) FROM SFDepth WHERE PlayerID=642715"))==0,"DFA depth retained");
                check(database.read(db -> Sql.number(db,"SELECT count(*) FROM AllPlayers WHERE PlayerID=642715"))==1,"DFA global identity lost");
            });
            test("Failed main move rolls back corresponding DFA", database -> {
                String before=database.read(db -> ChartRepository.snapshot(db,TODAY)).toString();
                rejected(database,"{\"playerId\":699060,\"target\":\"active\",\"position\":\"INVALID\",\"moves\":[{\"playerId\":642715,\"action\":\"DFA\"}]}");
                check(before.equals(database.read(db -> ChartRepository.snapshot(db,TODAY)).toString()),"Paired move partially committed");
            });
            test("Option can promote a healthy 40-man reserve", database -> {
                move(database,"{\"playerId\":642715,\"target\":\"reserve\",\"moves\":[{\"playerId\":814154,\"action\":\"active\"}]}");
                check(database.read(db -> Sql.number(db,"SELECT On26 FROM SFGiants WHERE PlayerID=814154"))==1,"Replacement not promoted");
            });
            test("Current inactive interval masks flags but keeps rankings", database -> {
                List<Integer> before=database.read(db -> ChartRepository.order(db,"SS"));
                move(database,"{\"playerId\":642715,\"target\":\"IL10\",\"date\":\"2026-12-01\",\"endDate\":\"2026-12-20\",\"description\":\"Ankle sprain\"}");
                Map<String,Object> player=database.read(db -> ChartRepository.player(db,642715,TODAY));
                check(!Sql.flag(player,"On26") && Sql.flag(player,"On40") && Sql.flag(player,"IL10"),"Inactive flags");
                check(before.equals(database.read(db -> ChartRepository.order(db,"SS"))),"Inactive rank changed");
                Map<String,Object> expired=database.read(db -> ChartRepository.player(db,642715,LocalDate.of(2026,12,20)));
                check(!Sql.flag(expired,"IL10") && !Sql.flag(expired,"On26"),"Expiry auto-promoted player");
            });
            test("Future intervals start inclusively and end exclusively", database -> database.read(db -> {
                check(!Sql.flag(ChartRepository.player(db,806185,TODAY),"IL60"),"Future IL shown early");
                check(Sql.flag(ChartRepository.player(db,806185,LocalDate.of(2027,3,25)),"IL60"),"IL start excluded");
                check(!Sql.flag(ChartRepository.player(db,806185,LocalDate.of(2027,11,2)),"IL60"),"IL end not exclusive");
                return null;
            }));
            test("7-day transfer closes old interval and uses new description", database -> {
                move(database,"{\"playerId\":642715,\"target\":\"IL7\",\"date\":\"2026-12-01\",\"endDate\":\"2026-12-10\"}");
                move(database,"{\"playerId\":642715,\"target\":\"IL60\",\"date\":\"2026-12-01\",\"endDate\":\"2027-02-01\",\"description\":\"Shoulder surgery\"}");
                check(database.read(db -> Sql.number(db,"SELECT count(*) FROM Inactive WHERE PlayerID=642715 AND Type='IL60' AND Description='Shoulder surgery'"))==1,"Description retained concussion");
                check(!Sql.flag(database.read(db -> ChartRepository.player(db,642715,TODAY)),"On40"),"IL60 consumes spot");
            });
            test("Return from inactive closes history and restores chosen roster", database -> {
                move(database,"{\"playerId\":642715,\"target\":\"IL7\",\"date\":\"2026-11-30\",\"endDate\":\"2026-12-10\"}");
                move(database,"{\"playerId\":642715,\"target\":\"active\",\"date\":\"2026-12-01\"}");
                check(Sql.flag(database.read(db -> ChartRepository.player(db,642715,TODAY)),"On26"),"Not reinstated");
                check(database.read(db -> Sql.number(db,"SELECT count(*) FROM Inactive WHERE PlayerID=642715 AND EndDate='2026-12-01'"))==1,"History missing");
            });
            test("Pitcher IL rules, missing dates and overlaps are rejected", database -> {
                rejected(database,"{\"playerId\":657277,\"target\":\"IL10\",\"date\":\"2026-12-01\",\"endDate\":\"2026-12-20\",\"description\":\"Sore arm\"}");
                rejected(database,"{\"playerId\":642715,\"target\":\"IL15\",\"date\":\"2026-12-01\",\"endDate\":\"2026-12-20\",\"description\":\"Sore arm\"}");
                rejected(database,"{\"playerId\":642715,\"target\":\"Paternity\",\"endDate\":\"2026-12-04\"}");
                rejected(database,"{\"playerId\":806185,\"target\":\"IL60\",\"date\":\"2026-12-01\",\"endDate\":\"2027-04-01\",\"description\":\"Surgery\"}");
            });
            test("Paternity and Restricted need dates but not descriptions", database -> {
                move(database,"{\"playerId\":642715,\"target\":\"Paternity\",\"date\":\"2026-12-01\",\"endDate\":\"2026-12-04\"}");
                check(Sql.flag(database.read(db -> ChartRepository.player(db,642715,TODAY)),"On40"),"Paternity removed 40-man");
                move(database,"{\"playerId\":664056,\"target\":\"Restricted\",\"date\":\"2026-12-01\",\"endDate\":\"2026-12-20\"}");
                check(!Sql.flag(database.read(db -> ChartRepository.player(db,664056,TODAY)),"On40"),"Restricted consumes 40-man");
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
            test("Failed initialization removes partial DB and allows retry", database -> {
                Path badRoot=temporary.resolve("bad-project");
                Files.createDirectories(badRoot.resolve("db"));
                Files.createDirectories(badRoot.resolve("data"));
                Files.copy(root.resolve("db/create_schema.sql"),badRoot.resolve("db/create_schema.sql"));
                Path file=temporary.resolve("failed.db");
                try { new Database(file).initialize(badRoot); throw new AssertionError("Missing input accepted"); }
                catch (java.io.IOException expected) { /* expected */ }
                check(!Files.exists(file),"Failed DB left behind");
                new Database(file).initialize(root);
            });
            test("Unsupported existing DB is not overwritten", database -> {
                Path file=temporary.resolve("legacy.db"); Files.writeString(file,"existing data");
                try { new Database(file).initialize(root); throw new AssertionError("Invalid DB accepted"); }
                catch (Exception expected) { /* expected */ }
                check(Files.readString(file).equals("existing data"),"Existing data overwritten");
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
