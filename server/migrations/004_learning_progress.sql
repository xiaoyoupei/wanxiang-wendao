USE wanxiang_wendao;

CREATE TABLE IF NOT EXISTS learning_progress (
  user_id CHAR(36) NOT NULL,
  concept_id VARCHAR(120) NOT NULL,
  stage TINYINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, concept_id),
  CONSTRAINT learning_progress_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
