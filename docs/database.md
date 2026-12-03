# Database design

![ER diagram of the five tables](er-diagram.svg)

The same diagram is in `er-diagram.png` (2400 x 1280) for documents and slides.
The Mermaid source below draws it again on sites that render Mermaid.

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
- **Positions**(PositionCode, PositionName): PositionCode determines PositionName, and each name is unique, so PositionName also determines PositionCode. Both are candidate keys.
- **SFDepth**(PlayerID, PositionCode, DepthRank): (PlayerID, PositionCode) determines DepthRank; (PositionCode, DepthRank) determines PlayerID. Both determinants are candidate keys.
- **Inactive**(EntryID, PlayerID, Type, StartDate, EndDate, Description, EndEvent): EntryID determines all other attributes. A player may have multiple historical placements of the same type.

Each nontrivial dependency has a candidate key as determinant. Jersey numbers,
names, and inactive dates are not treated as globally unique identifiers.

## BCNF check (December 2, 2026)

Method: list each relation's functional dependencies from what the data means,
find the candidate keys, and confirm that the left side of every nontrivial
dependency is a superkey. Then query the database for counterexamples to
dependencies that might look plausible.

| Relation | Candidate keys | Nontrivial dependencies | Result |
| --- | --- | --- | --- |
| AllPlayers | PlayerID | PlayerID → FirstName, LastName, Bat, Throw, Position | BCNF |
| SFGiants | PlayerID | PlayerID → JerseyNumber, On26, On40, MiLB | BCNF |
| Positions | PositionCode; PositionName | PositionCode → PositionName; PositionName → PositionCode | BCNF |
| SFDepth | (PlayerID, PositionCode); (PositionCode, DepthRank) | (PlayerID, PositionCode) → DepthRank; (PositionCode, DepthRank) → PlayerID | BCNF |
| Inactive | EntryID | EntryID → PlayerID, Type, StartDate, EndDate, Description, EndEvent | BCNF |

Dependencies that do not hold, checked against the initial data:

- Names do not identify players: 106 first-and-last-name pairs belong to two or
  more catalog players.
- JerseyNumber does not identify a Giants player: −1 (no number) is shared by four
  players, and the schema does not make numbers unique.
- Type does not determine Description: IL10, IL15 and IL60 rows carry 17, 16 and
  18 different descriptions. The app fills in a fixed description only for IL7,
  Paternity and Restricted; that is an input default, not a dependency.
- PlayerID does not determine an Inactive row: 20 players have more than one placement.
- (PlayerID, StartDate) happens to be unique today, but a same-day transfer can
  create two rows with the same start, so it is not declared a key. If it were
  one, it would be a candidate key and BCNF would still hold.
- On26, On40 and MiLB are linked by CHECK constraints (On26 <= On40,
  On26 + MiLB <= 1). These limit values; they are not functional dependencies.

Every relation is therefore in BCNF, and so also in 3NF, 2NF and 1NF (each column
holds one value, with no repeating groups).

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
