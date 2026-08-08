USE wanxiang_wendao;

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
  CONSTRAINT project_milestone_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

SET @reward_stones_exists = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'daily_task_progress'
    AND COLUMN_NAME = 'reward_stones'
);
SET @add_reward_stones = IF(
  @reward_stones_exists = 0,
  'ALTER TABLE daily_task_progress ADD COLUMN reward_stones INT UNSIGNED NOT NULL DEFAULT 0 AFTER reward_score',
  'SELECT 1'
);
PREPARE add_reward_stones_statement FROM @add_reward_stones;
EXECUTE add_reward_stones_statement;
DEALLOCATE PREPARE add_reward_stones_statement;

SET @milestone_index_exists = (
  SELECT COUNT(*)
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'project_milestone_progress'
    AND INDEX_NAME = 'project_milestone_verified'
);
SET @add_milestone_index = IF(
  @milestone_index_exists = 0,
  'CREATE INDEX project_milestone_verified ON project_milestone_progress (project_id, milestone_key, server_passed, verified_at)',
  'SELECT 1'
);
PREPARE add_milestone_index_statement FROM @add_milestone_index;
EXECUTE add_milestone_index_statement;
DEALLOCATE PREPARE add_milestone_index_statement;

-- Preserve 1.0.0 history without trusting it as chapter proof. Existing aggregate
-- Test counts remain visible in project_progress, while milestone authority starts in
-- project_milestone_progress after a server-side verification.
