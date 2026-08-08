USE wanxiang_wendao;

CREATE TABLE IF NOT EXISTS journey_reflections (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  step_key VARCHAR(80) NOT NULL,
  answer TEXT NOT NULL,
  hint_level TINYINT UNSIGNED NOT NULL DEFAULT 0,
  duration_ms INT UNSIGNED NULL,
  passed BOOLEAN NOT NULL DEFAULT FALSE,
  feedback VARCHAR(600) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY journey_reflection_step (user_id, step_key),
  CONSTRAINT journey_reflections_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS learning_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  event_name VARCHAR(64) NOT NULL,
  scope VARCHAR(80) NOT NULL,
  hint_level TINYINT UNSIGNED NULL,
  duration_ms INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX learning_events_user_created (user_id, created_at),
  INDEX learning_events_name_created (event_name, created_at),
  CONSTRAINT learning_events_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
