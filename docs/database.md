# Database design

```mermaid
erDiagram
    AllPlayers ||--o| SFGiants : membership
    AllPlayers ||--o{ Inactive : history
    SFGiants ||--o{ SFDepth : assignments
    Positions ||--o{ SFDepth : rankings
    AllPlayers {
        INTEGER PlayerID PK
        TEXT FirstName
        TEXT LastName
        TEXT Bat
        TEXT Throw
        TEXT Position
    }
    SFGiants {
        INTEGER PlayerID PK,FK
        INTEGER JerseyNumber
        INTEGER On26
        INTEGER On40
        INTEGER MiLB
    }
    Positions {
        TEXT PositionCode PK
        TEXT PositionName
    }
    SFDepth {
        INTEGER PlayerID PK,FK
        TEXT PositionCode PK,FK
        INTEGER DepthRank
    }
    Inactive {
        INTEGER EntryID PK
        INTEGER PlayerID FK
        TEXT Type
        TEXT StartDate
        TEXT EndDate
        TEXT Description
        TEXT EndEvent
    }
```

All attributes are NOT NULL. The five relation names match the five input filenames.
SFGiants identity fields and old IL flags are removed during normalization, not
maintained as duplicate sources of truth. Historical Inactive players need not
have current SFGiants membership.

## BCNF relations

Under the application's intended functional dependencies:

- **AllPlayers**(PlayerID, FirstName, LastName, Bat, Throw, Position): PlayerID determines all other attributes.
- **SFGiants**(PlayerID, JerseyNumber, On26, On40, MiLB): PlayerID determines all other attributes.
- **Positions**(PositionCode, PositionName): PositionCode determines PositionName.
- **SFDepth**(PlayerID, PositionCode, DepthRank): (PlayerID, PositionCode) determines DepthRank; (PositionCode, DepthRank) determines PlayerID. Both determinants are candidate keys.
- **Inactive**(EntryID, PlayerID, Type, StartDate, EndDate, Description, EndEvent): EntryID determines all other attributes. A player may have multiple historical placements of the same type.

Each nontrivial dependency has a candidate key as determinant. Jersey numbers,
names, and inactive dates are not treated as globally unique identifiers.

## Constraints and enforcement

- Player IDs must be positive. SFGiants references AllPlayers; SFDepth references
  SFGiants and Positions. Removing membership cascades only to depth assignments.
- Rank must be positive, with unique player-position and position-rank pairs.
  Contiguous ranking after a change is enforced by the transactional reorder service.
- JerseyNumber is -1 or 0–99; -1 is displayed as an empty number.
- Bat/Throw must be L, R, or S. AllPlayers.Position retains the source catalog role,
  including X and TWP, without forcing an assignable depth position.
- Membership flags must be 0/1, with On26 <= On40 and On26 + MiLB <= 1.
- Inactive.Type is one of IL7, IL10, IL15, IL60, Paternity, Restricted.
- Date columns use validated ISO dates and EndDate >= StartDate. Zero-length history
  can represent a same-day correction/transfer; it is never current.
- Overlap prevention and roster capacities span rows. The importer and Java service
  validate these rules within transactions. They are not arbitrary SQLite CHECKs.
  Direct manual SQL writes must respect the same business rules.
- Indexes support per-position ordering, player/date history lookup, and catalog names.
  Contains-name searches remain intentionally bounded to 50 rows; at 7,869 players
  a full-text engine is unnecessary.

The API retains the names Players and Depth for the browser's response objects;
these are aliases, not extra database tables. Current IL flags are derived in Java's
SELECT query and never added as redundant stored columns.
