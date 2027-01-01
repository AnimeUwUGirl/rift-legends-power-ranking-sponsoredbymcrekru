CREATE TABLE IF NOT EXISTS career_matches (
  account_id TEXT NOT NULL,
  match_id TEXT NOT NULL,
  completed_at INTEGER NOT NULL,
  nickname TEXT NOT NULL,
  board_label TEXT NOT NULL,
  final_score INTEGER NOT NULL,
  earned INTEGER NOT NULL,
  lost INTEGER NOT NULL,
  outcome TEXT NOT NULL CHECK(outcome IN ('win','loss','draw','practice')),
  player_count INTEGER NOT NULL,
  PRIMARY KEY(account_id,match_id)
);
