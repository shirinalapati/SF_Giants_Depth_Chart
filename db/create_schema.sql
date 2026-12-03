-- Run against an empty database. Existing databases are never reset at startup.
PRAGMA foreign_keys = ON;

CREATE TABLE Positions (
    PositionCode TEXT PRIMARY KEY NOT NULL CHECK (length(trim(PositionCode)) > 0),
    PositionName TEXT NOT NULL CHECK (length(trim(PositionName)) > 0)
);

-- Position is the catalog's primary role. X and TWP are valid catalog values,
-- even though they are not assignable depth-chart positions in Positions.
CREATE TABLE AllPlayers (
    PlayerID INTEGER PRIMARY KEY NOT NULL CHECK (PlayerID > 0),
    FirstName TEXT NOT NULL CHECK (length(trim(FirstName)) > 0),
    LastName TEXT NOT NULL CHECK (length(trim(LastName)) > 0),
    Bat TEXT NOT NULL CHECK (Bat IN ('L', 'R', 'S')),
    Throw TEXT NOT NULL CHECK (Throw IN ('L', 'R', 'S')),
    Position TEXT NOT NULL CHECK (length(trim(Position)) > 0)
);

-- Identity fields are joined from AllPlayers. Inactive flags are derived from
-- Inactive dates, rather than storing the redundant flags in the source CSV.
CREATE TABLE SFGiants (
    PlayerID INTEGER PRIMARY KEY NOT NULL REFERENCES AllPlayers(PlayerID),
    JerseyNumber INTEGER NOT NULL DEFAULT -1 CHECK (JerseyNumber BETWEEN -1 AND 99),
    On26 INTEGER NOT NULL CHECK (On26 IN (0, 1)),
    On40 INTEGER NOT NULL CHECK (On40 IN (0, 1)),
    MiLB INTEGER NOT NULL CHECK (MiLB IN (0, 1)),
    CHECK (On26 <= On40),
    CHECK (On26 + MiLB <= 1)
);

CREATE TABLE SFDepth (
    PlayerID INTEGER NOT NULL REFERENCES SFGiants(PlayerID) ON DELETE CASCADE,
    PositionCode TEXT NOT NULL REFERENCES Positions(PositionCode),
    DepthRank INTEGER NOT NULL CHECK (DepthRank > 0),
    PRIMARY KEY (PlayerID, PositionCode),
    UNIQUE (PositionCode, DepthRank)
);

-- History belongs to a catalog player, even after a trade removes team membership.
-- EndDate is exclusive: StartDate <= today AND today < EndDate.
CREATE TABLE Inactive (
    EntryID INTEGER PRIMARY KEY NOT NULL,
    PlayerID INTEGER NOT NULL REFERENCES AllPlayers(PlayerID),
    Type TEXT NOT NULL CHECK (Type IN ('IL7','IL10','IL15','IL60','Paternity','Restricted')),
    StartDate TEXT NOT NULL CHECK (
        StartDate GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
        AND date(StartDate, '+0 days') IS StartDate),
    EndDate TEXT NOT NULL CHECK (
        EndDate GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
        AND date(EndDate, '+0 days') IS EndDate AND EndDate >= StartDate),
    Description TEXT NOT NULL CHECK (length(trim(Description)) > 0),
    EndEvent TEXT NOT NULL CHECK (length(trim(EndEvent)) > 0)
);

CREATE INDEX idx_inactive_player_dates ON Inactive(PlayerID, StartDate, EndDate);
CREATE INDEX idx_catalog_name ON AllPlayers(LastName COLLATE NOCASE, FirstName COLLATE NOCASE);
PRAGMA user_version = 1;
