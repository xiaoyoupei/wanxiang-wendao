USE wanxiang_wendao;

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
