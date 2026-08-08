USE wanxiang_wendao;

CREATE TABLE IF NOT EXISTS story_progress (
  user_id CHAR(36) NOT NULL,
  season_id VARCHAR(80) NOT NULL,
  current_day TINYINT UNSIGNED NOT NULL DEFAULT 1,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, season_id),
  CONSTRAINT story_progress_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS story_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  season_id VARCHAR(80) NOT NULL,
  event_key VARCHAR(120) NOT NULL,
  payload_json JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY story_event_unique (user_id, season_id, event_key),
  INDEX story_events_user_created (user_id, season_id, created_at),
  CONSTRAINT story_events_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS npc_relations (
  user_id CHAR(36) NOT NULL,
  npc_id VARCHAR(80) NOT NULL,
  relation_level TINYINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, npc_id),
  CONSTRAINT npc_relations_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS daily_task_progress (
  user_id CHAR(36) NOT NULL,
  task_date DATE NOT NULL,
  task_id VARCHAR(120) NOT NULL,
  reward_score INT UNSIGNED NOT NULL DEFAULT 0,
  completed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, task_date, task_id),
  INDEX daily_tasks_date (task_date, completed_at),
  CONSTRAINT daily_tasks_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS weekly_submissions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  challenge_id VARCHAR(100) NOT NULL,
  week_key VARCHAR(10) NOT NULL,
  score TINYINT UNSIGNED NOT NULL DEFAULT 0,
  passed BOOLEAN NOT NULL DEFAULT FALSE,
  duration_ms INT UNSIGNED NULL,
  code_hash CHAR(64) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX weekly_best_lookup (challenge_id, week_key, score, created_at),
  INDEX weekly_user_lookup (user_id, challenge_id, week_key),
  CONSTRAINT weekly_submissions_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
