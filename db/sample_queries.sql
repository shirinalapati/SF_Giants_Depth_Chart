-- SELECT: complete depth chart with player details.
SELECT p.PositionName, d.DepthRank, a.FirstName, a.LastName,
       g.JerseyNumber, a.Bat, a.Throw
FROM SFDepth d
JOIN Positions p ON p.PositionCode=d.PositionCode
JOIN AllPlayers a ON a.PlayerID=d.PlayerID
JOIN SFGiants g ON g.PlayerID=d.PlayerID
ORDER BY d.PositionCode, d.DepthRank;

-- SELECT: today's inactive history. EndDate is exclusive.
SELECT a.FirstName, a.LastName, i.Type, i.StartDate, i.EndDate, i.Description
FROM Inactive i JOIN AllPlayers a ON a.PlayerID=i.PlayerID
WHERE i.StartDate<=date('now','localtime') AND i.EndDate>date('now','localtime');

-- Prepared-statement templates used by the Java application.
-- Supply parameters through JDBC; do not run these with unbound values.
-- INSERT INTO SFDepth (PlayerID,PositionCode,DepthRank) VALUES (?,?,?);
-- UPDATE SFGiants SET JerseyNumber=? WHERE PlayerID=?;
-- DELETE FROM SFDepth WHERE PlayerID=? AND PositionCode=?;
-- UPDATE Inactive SET EndDate=?,EndEvent=? WHERE EntryID=?;
