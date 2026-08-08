CREATE DATABASE IF NOT EXISTS wanxiang_wendao CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE wanxiang_wendao;

CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) PRIMARY KEY,
  username VARCHAR(24) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('player','gm','admin') NOT NULL DEFAULT 'player',
  muted_until DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS players (
  user_id CHAR(36) PRIMARY KEY,
  display_name VARCHAR(24) NOT NULL,
  realm VARCHAR(24) NOT NULL,
  score INT NOT NULL DEFAULT 0,
  stones INT NOT NULL DEFAULT 0,
  x INT NOT NULL DEFAULT 760,
  y INT NOT NULL DEFAULT 530,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT players_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  channel ENUM('world','sect','direct') NOT NULL,
  sender_id CHAR(36) NOT NULL,
  target_id CHAR(36) NULL,
  content VARCHAR(400) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX chat_channel_created (channel, created_at),
  CONSTRAINT chat_sender_fk FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS inventory_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  item_key VARCHAR(80) NOT NULL,
  quantity INT NOT NULL DEFAULT 1,
  tradable BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE KEY inventory_item_unique (user_id, item_key),
  CONSTRAINT inventory_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS trade_offers (
  id CHAR(36) PRIMARY KEY,
  seller_id CHAR(36) NOT NULL,
  buyer_id CHAR(36) NULL,
  status ENUM('open','accepted','cancelled','expired') NOT NULL DEFAULT 'open',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT trade_seller_fk FOREIGN KEY (seller_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS challenge_attempts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  challenge_key VARCHAR(80) NOT NULL,
  passed BOOLEAN NOT NULL,
  duration_ms INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX challenge_attempt_user_created (user_id, created_at),
  CONSTRAINT challenge_attempt_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS journey_progress (
  user_id CHAR(36) NOT NULL,
  step_key VARCHAR(80) NOT NULL,
  completed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, step_key),
  CONSTRAINT journey_progress_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS project_progress (
  user_id CHAR(36) NOT NULL,
  project_id VARCHAR(80) NOT NULL,
  stage TINYINT UNSIGNED NOT NULL DEFAULT 0,
  tests_passed INT UNSIGNED NOT NULL DEFAULT 0,
  last_passed BOOLEAN NOT NULL DEFAULT FALSE,
  last_run_at TIMESTAMP NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, project_id),
  CONSTRAINT project_progress_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS project_runs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  project_id VARCHAR(80) NOT NULL,
  run_kind ENUM('entry','test') NOT NULL,
  passed BOOLEAN NOT NULL,
  output TEXT NOT NULL,
  duration_ms INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX project_runs_user_created (user_id, project_id, created_at),
  CONSTRAINT project_runs_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS feynman_submissions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  project_id VARCHAR(80) NOT NULL,
  milestone_key VARCHAR(80) NOT NULL,
  answer TEXT NOT NULL,
  score TINYINT UNSIGNED NOT NULL,
  passed BOOLEAN NOT NULL,
  feedback VARCHAR(600) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX feynman_user_project_created (user_id, project_id, created_at),
  CONSTRAINT feynman_submissions_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS project_milestone_progress (
  user_id CHAR(36) NOT NULL,
  project_id VARCHAR(80) NOT NULL,
  milestone_key VARCHAR(80) NOT NULL,
  local_runs INT UNSIGNED NOT NULL DEFAULT 0,
  server_attempts INT UNSIGNED NOT NULL DEFAULT 0,
  server_passed BOOLEAN NOT NULL DEFAULT FALSE,
  last_output TEXT NULL,
  verified_at TIMESTAMP NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, project_id, milestone_key),
  INDEX project_milestone_verified (project_id, milestone_key, server_passed, verified_at),
  CONSTRAINT project_milestone_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_blocks (
  owner_id CHAR(36) NOT NULL,
  target_id CHAR(36) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (owner_id, target_id),
  CONSTRAINT user_blocks_owner_fk FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT user_blocks_target_fk FOREIGN KEY (target_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS chat_reports (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reporter_id CHAR(36) NOT NULL,
  message_ref VARCHAR(100) NOT NULL,
  reason VARCHAR(300) NOT NULL,
  status ENUM('open','reviewed','dismissed') NOT NULL DEFAULT 'open',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX chat_reports_status_created (status, created_at),
  CONSTRAINT chat_reports_reporter_fk FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS moderation_actions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_id CHAR(36) NOT NULL,
  target_id CHAR(36) NOT NULL,
  action VARCHAR(32) NOT NULL,
  reason VARCHAR(300) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX moderation_target_created (target_id, created_at),
  CONSTRAINT moderation_actor_fk FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT moderation_target_fk FOREIGN KEY (target_id) REFERENCES users(id) ON DELETE CASCADE
);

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
  reward_stones INT UNSIGNED NOT NULL DEFAULT 0,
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
