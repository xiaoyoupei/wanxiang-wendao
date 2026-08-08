import mysql from 'mysql2/promise'

export function createDatabase(url: string) {
  const pool = mysql.createPool(url)
  return {
    pool,
    async ensureProjectTables() {
      try {
        await pool.query(`CREATE TABLE IF NOT EXISTS project_progress (
        user_id CHAR(36) NOT NULL,
        project_id VARCHAR(80) NOT NULL,
        stage TINYINT UNSIGNED NOT NULL DEFAULT 0,
        tests_passed INT UNSIGNED NOT NULL DEFAULT 0,
        last_passed BOOLEAN NOT NULL DEFAULT FALSE,
        last_run_at TIMESTAMP NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, project_id),
        CONSTRAINT project_progress_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`)
        await pool.query(`CREATE TABLE IF NOT EXISTS project_runs (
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
        )`)
        await pool.query(`CREATE TABLE IF NOT EXISTS feynman_submissions (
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
        )`)
        await pool.query(`CREATE TABLE IF NOT EXISTS project_milestone_progress (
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
        )`)
      } catch (error) {
        const code = (error as { code?: string }).code
        if (code === 'ER_TABLEACCESS_DENIED_ERROR' || code === 'ER_DBACCESS_DENIED_ERROR') {
          console.warn('[database] 项目学习表尚未初始化；当前应用账号没有建表权限。请使用管理员账号依次执行 server/migrations 下的项目迁移。')
          return { ready: false }
        }
        throw error
      }
      return { ready: true }
    },
    async ensureStoryTables() {
      try {
        await pool.query(`CREATE TABLE IF NOT EXISTS story_progress (
          user_id CHAR(36) NOT NULL, season_id VARCHAR(80) NOT NULL, current_day TINYINT UNSIGNED NOT NULL DEFAULT 1,
          completed BOOLEAN NOT NULL DEFAULT FALSE, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (user_id, season_id), CONSTRAINT story_progress_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`)
        await pool.query(`CREATE TABLE IF NOT EXISTS story_events (
          id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id CHAR(36) NOT NULL, season_id VARCHAR(80) NOT NULL,
          event_key VARCHAR(120) NOT NULL, payload_json JSON NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE KEY story_event_unique (user_id, season_id, event_key), INDEX story_events_user_created (user_id, season_id, created_at),
          CONSTRAINT story_events_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`)
        await pool.query(`CREATE TABLE IF NOT EXISTS npc_relations (
          user_id CHAR(36) NOT NULL, npc_id VARCHAR(80) NOT NULL, relation_level TINYINT UNSIGNED NOT NULL DEFAULT 0,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (user_id, npc_id), CONSTRAINT npc_relations_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`)
        await pool.query(`CREATE TABLE IF NOT EXISTS daily_task_progress (
          user_id CHAR(36) NOT NULL, task_date DATE NOT NULL, task_id VARCHAR(120) NOT NULL,
          reward_score INT UNSIGNED NOT NULL DEFAULT 0, reward_stones INT UNSIGNED NOT NULL DEFAULT 0,
          completed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (user_id, task_date, task_id), INDEX daily_tasks_date (task_date, completed_at),
          CONSTRAINT daily_tasks_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`)
        try {
          await pool.query('ALTER TABLE daily_task_progress ADD COLUMN reward_stones INT UNSIGNED NOT NULL DEFAULT 0 AFTER reward_score')
        } catch (error) {
          if ((error as { code?: string }).code !== 'ER_DUP_FIELDNAME') throw error
        }
        await pool.query(`CREATE TABLE IF NOT EXISTS weekly_submissions (
          id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id CHAR(36) NOT NULL, challenge_id VARCHAR(100) NOT NULL,
          week_key VARCHAR(10) NOT NULL, score TINYINT UNSIGNED NOT NULL DEFAULT 0, passed BOOLEAN NOT NULL DEFAULT FALSE,
          duration_ms INT UNSIGNED NULL, code_hash CHAR(64) NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          INDEX weekly_best_lookup (challenge_id, week_key, score, created_at), INDEX weekly_user_lookup (user_id, challenge_id, week_key),
          CONSTRAINT weekly_submissions_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`)
      } catch (error) {
        const code = (error as { code?: string }).code
        if (code === 'ER_TABLEACCESS_DENIED_ERROR' || code === 'ER_DBACCESS_DENIED_ERROR') {
          console.warn('[database] 剧情任务表尚未初始化；请使用管理员账号执行 server/migrations/003_story_season.sql。')
          return { ready: false }
        }
        throw error
      }
      return { ready: true }
    },
    async ensureLearningTables() {
      try {
        await pool.query(`CREATE TABLE IF NOT EXISTS learning_progress (
          user_id CHAR(36) NOT NULL,
          concept_id VARCHAR(120) NOT NULL,
          stage TINYINT UNSIGNED NOT NULL DEFAULT 0,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (user_id, concept_id),
          CONSTRAINT learning_progress_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`)
        await pool.query(`CREATE TABLE IF NOT EXISTS journey_reflections (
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
        )`)
        await pool.query(`CREATE TABLE IF NOT EXISTS learning_events (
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
        )`)
      } catch (error) {
        const code = (error as { code?: string }).code
        if (code === 'ER_TABLEACCESS_DENIED_ERROR' || code === 'ER_DBACCESS_DENIED_ERROR') {
          console.warn('[database] 功法进度表尚未初始化；请使用管理员账号执行 server/migrations/004_learning_progress.sql。')
          return { ready: false }
        }
        throw error
      }
      return { ready: true }
    },
    async findUser(username: string) {
      const [rows] = await pool.query<mysql.RowDataPacket[]>('SELECT id, username, password_hash, role FROM users WHERE username = ? LIMIT 1', [username])
      return rows[0] as { id: string; username: string; password_hash: string; role: string } | undefined
    },
    async createUser(id: string, username: string, passwordHash: string) {
      await pool.execute('INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)', [id, username, passwordHash])
      await pool.execute('INSERT INTO players (user_id, display_name, realm) VALUES (?, ?, ?)', [id, username, '炼气一层'])
    },
    async player(id: string) {
      const [rows] = await pool.query<mysql.RowDataPacket[]>('SELECT display_name, realm, score, stones, x, y FROM players WHERE user_id = ? LIMIT 1', [id])
      return rows[0] as { display_name: string; realm: string; score: number; stones: number; x: number; y: number } | undefined
    },
    async savePosition(id: string, x: number, y: number) {
      await pool.execute('UPDATE players SET x = ?, y = ? WHERE user_id = ?', [Math.round(x), Math.round(y), id])
    },
    async journeySteps(id: string) {
      const [rows] = await pool.query<mysql.RowDataPacket[]>('SELECT step_key FROM journey_progress WHERE user_id = ? ORDER BY completed_at ASC', [id])
      return rows.map((row) => String(row.step_key))
    },
    async learningProgress(id: string) {
      const [rows] = await pool.query<mysql.RowDataPacket[]>('SELECT concept_id, stage, updated_at FROM learning_progress WHERE user_id = ? ORDER BY updated_at ASC', [id])
      return rows
    },
    async saveLearningProgress(id: string, conceptId: string, stage: number) {
      await pool.execute(`INSERT INTO learning_progress (user_id, concept_id, stage) VALUES (?, ?, ?)
        ON DUPLICATE KEY UPDATE stage = GREATEST(stage, VALUES(stage)), updated_at = CURRENT_TIMESTAMP`, [id, conceptId.slice(0, 120), Math.max(0, Math.min(5, Math.trunc(stage)))])
      const [rows] = await pool.query<mysql.RowDataPacket[]>('SELECT concept_id, stage, updated_at FROM learning_progress WHERE user_id = ? ORDER BY updated_at ASC', [id])
      return rows
    },
    async completeJourneyStep(id: string, stepKey: string, scoreReward: number, stoneReward: number) {
      const [result] = await pool.execute<mysql.ResultSetHeader>('INSERT IGNORE INTO journey_progress (user_id, step_key) VALUES (?, ?)', [id, stepKey])
      if (result.affectedRows) await pool.execute('UPDATE players SET score = score + ?, stones = stones + ? WHERE user_id = ?', [scoreReward, stoneReward, id])
      return Boolean(result.affectedRows)
    },
    async journeyReflection(id: string, stepKey: string) {
      const [rows] = await pool.query<mysql.RowDataPacket[]>('SELECT step_key, hint_level, duration_ms, passed, feedback, created_at FROM journey_reflections WHERE user_id = ? AND step_key = ? LIMIT 1', [id, stepKey])
      return rows[0] as { step_key: string; hint_level: number; duration_ms: number | null; passed: number | boolean; feedback: string; created_at?: Date } | undefined
    },
    async recordJourneyReflection(id: string, stepKey: string, answer: string, hintLevel: number, durationMs: number | null, passed: boolean, feedback: string) {
      await pool.execute(`INSERT INTO journey_reflections (user_id, step_key, answer, hint_level, duration_ms, passed, feedback)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE answer = VALUES(answer), hint_level = VALUES(hint_level), duration_ms = VALUES(duration_ms),
          passed = VALUES(passed), feedback = VALUES(feedback), created_at = CURRENT_TIMESTAMP`, [id, stepKey.slice(0, 80), answer.slice(0, 4000), Math.max(0, Math.min(3, Math.trunc(hintLevel))), durationMs, passed, feedback.slice(0, 600)])
      return this.journeyReflection(id, stepKey)
    },
    async recordLearningEvent(id: string, eventName: string, scope: string, hintLevel: number | null, durationMs: number | null) {
      await pool.execute('INSERT INTO learning_events (user_id, event_name, scope, hint_level, duration_ms) VALUES (?, ?, ?, ?, ?)', [id, eventName.slice(0, 64), scope.slice(0, 80), hintLevel, durationMs])
    },
    async projectProgress(id: string, projectId?: string) {
      const query = projectId
        ? 'SELECT project_id, stage, tests_passed, last_passed, last_run_at, updated_at FROM project_progress WHERE user_id = ? AND project_id = ?'
        : 'SELECT project_id, stage, tests_passed, last_passed, last_run_at, updated_at FROM project_progress WHERE user_id = ? ORDER BY updated_at DESC'
      const params = projectId ? [id, projectId] : [id]
      const [rows] = await pool.query<mysql.RowDataPacket[]>(query, params)
      return rows
    },
    async recordProjectRun(id: string, projectId: string, kind: 'entry' | 'test', passed: boolean, output: string, durationMs: number | null, milestoneKey?: string) {
      await pool.execute('INSERT INTO project_runs (user_id, project_id, run_kind, passed, output, duration_ms) VALUES (?, ?, ?, ?, ?, ?)', [id, projectId, kind, passed, output.slice(0, 16000), durationMs])
      await pool.execute(`INSERT INTO project_progress (user_id, project_id, last_passed, last_run_at, tests_passed)
        VALUES (?, ?, FALSE, CURRENT_TIMESTAMP, 0)
        ON DUPLICATE KEY UPDATE last_run_at = CURRENT_TIMESTAMP`, [id, projectId])
      if (milestoneKey) await pool.execute(`INSERT INTO project_milestone_progress (user_id, project_id, milestone_key, local_runs)
        VALUES (?, ?, ?, 1)
        ON DUPLICATE KEY UPDATE local_runs = local_runs + 1`, [id, projectId, milestoneKey.slice(0, 80)])
    },
    async milestoneProgress(id: string, projectId: string) {
      const [rows] = await pool.query<mysql.RowDataPacket[]>("SELECT milestone_key, local_runs, server_attempts, server_passed, last_output, verified_at, updated_at FROM project_milestone_progress WHERE user_id = ? AND project_id = ? AND milestone_key NOT LIKE 'code-review:%' ORDER BY updated_at ASC", [id, projectId])
      return rows as unknown as Array<{ milestone_key: string; local_runs: number; server_attempts: number; server_passed: number | boolean; last_output?: string; verified_at?: Date; updated_at?: Date }>
    },
    async recordMilestoneVerification(id: string, projectId: string, milestoneKey: string, passed: boolean, output: string) {
      const connection = await pool.getConnection()
      try {
        await connection.beginTransaction()
        await connection.execute(`INSERT INTO project_milestone_progress (user_id, project_id, milestone_key, server_attempts, server_passed, last_output, verified_at)
          VALUES (?, ?, ?, 1, ?, ?, IF(?, CURRENT_TIMESTAMP, NULL))
          ON DUPLICATE KEY UPDATE server_attempts = server_attempts + 1, server_passed = server_passed OR VALUES(server_passed),
            last_output = VALUES(last_output), verified_at = IF(server_passed OR VALUES(server_passed), COALESCE(verified_at, CURRENT_TIMESTAMP), NULL)`, [id, projectId, milestoneKey, passed, output.slice(0, 16000), passed])
        await connection.execute(`INSERT INTO project_progress (user_id, project_id, stage, tests_passed, last_passed, last_run_at)
          VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
          ON DUPLICATE KEY UPDATE stage = GREATEST(stage, VALUES(stage)), tests_passed = tests_passed + VALUES(tests_passed),
            last_passed = VALUES(last_passed), last_run_at = CURRENT_TIMESTAMP`, [id, projectId, passed ? 1 : 0, passed ? 1 : 0, passed])
        await connection.commit()
      } catch (error) {
        await connection.rollback()
        throw error
      } finally {
        connection.release()
      }
    },
    async recentProjectRuns(id: string, projectId: string) {
      const [rows] = await pool.query<mysql.RowDataPacket[]>('SELECT id, run_kind, passed, output, duration_ms, created_at FROM project_runs WHERE user_id = ? AND project_id = ? ORDER BY id DESC LIMIT 20', [id, projectId])
      return rows
    },
    async recordFeynmanSubmission(id: string, projectId: string, milestoneKey: string, answer: string, score: number, passed: boolean, feedback: string) {
      await pool.execute('INSERT INTO feynman_submissions (user_id, project_id, milestone_key, answer, score, passed, feedback) VALUES (?, ?, ?, ?, ?, ?, ?)', [id, projectId, milestoneKey, answer.slice(0, 4000), score, passed, feedback.slice(0, 600)])
      if (passed) await pool.execute('UPDATE project_progress SET stage = GREATEST(stage, 1) WHERE user_id = ? AND project_id = ?', [id, projectId])
    },
    async feynmanProgress(id: string, projectId: string) {
      const [rows] = await pool.query<mysql.RowDataPacket[]>(`SELECT selected.milestone_key, summary.passed, summary.score,
          selected.answer, selected.feedback, selected.created_at AS updated_at
        FROM feynman_submissions selected
        JOIN (
          SELECT milestone_key, MAX(passed) AS passed, MAX(score) AS score,
            COALESCE(MAX(CASE WHEN passed THEN id END), MAX(id)) AS selected_id
          FROM feynman_submissions WHERE user_id = ? AND project_id = ? GROUP BY milestone_key
        ) summary ON summary.selected_id = selected.id
        ORDER BY selected.created_at ASC`, [id, projectId])
      return rows.map((row) => ({ ...row, submitted: true })) as unknown as Array<{ milestone_key: string; submitted: boolean; passed: number | boolean; score: number; answer?: string; feedback?: string; updated_at?: Date }>
    },
    async recordCodeReview(id: string, projectId: string, milestoneKey: string, codeHash: string, passed: boolean, feedback: string) {
      const reviewKey = `code-review:${milestoneKey}`
      const output = JSON.stringify({ codeHash, feedback: feedback.slice(0, 1200) })
      await pool.execute(`INSERT INTO project_milestone_progress (user_id, project_id, milestone_key, server_attempts, server_passed, last_output, verified_at)
        VALUES (?, ?, ?, 1, ?, ?, IF(?, CURRENT_TIMESTAMP, NULL))
        ON DUPLICATE KEY UPDATE server_attempts = server_attempts + 1, server_passed = VALUES(server_passed),
          last_output = VALUES(last_output), verified_at = IF(VALUES(server_passed), CURRENT_TIMESTAMP, NULL)`, [id, projectId, reviewKey, passed, output, passed])
    },
    async codeReviewProgress(id: string, projectId: string) {
      const [rows] = await pool.query<mysql.RowDataPacket[]>(`SELECT milestone_key, server_passed, last_output, updated_at
        FROM project_milestone_progress
        WHERE user_id = ? AND project_id = ? AND milestone_key LIKE 'code-review:%'
        ORDER BY updated_at ASC`, [id, projectId])
      return rows.map((row) => {
        let detail: { codeHash?: string; feedback?: string } = {}
        try { detail = JSON.parse(String(row.last_output || '{}')) as { codeHash?: string; feedback?: string } } catch { detail = { feedback: String(row.last_output || '') } }
        return { milestone_key: String(row.milestone_key).slice('code-review:'.length), code_hash: detail.codeHash || '', passed: row.server_passed as number | boolean, feedback: detail.feedback || '', updated_at: row.updated_at as Date | undefined }
      })
    },
    async storyState(id: string, seasonId: string) {
      await pool.execute('INSERT IGNORE INTO story_progress (user_id, season_id) VALUES (?, ?)', [id, seasonId])
      const [progress] = await pool.query<mysql.RowDataPacket[]>('SELECT current_day, completed, updated_at FROM story_progress WHERE user_id = ? AND season_id = ? LIMIT 1', [id, seasonId])
      const [eventRows] = await pool.query<mysql.RowDataPacket[]>('SELECT event_key, payload_json, created_at FROM story_events WHERE user_id = ? AND season_id = ? ORDER BY id ASC', [id, seasonId])
      const events = eventRows as unknown as Array<{ event_key: string; payload_json?: unknown; created_at?: Date }>
      const [relations] = await pool.query<mysql.RowDataPacket[]>('SELECT npc_id, relation_level FROM npc_relations WHERE user_id = ? ORDER BY npc_id', [id])
      const [daily] = await pool.query<mysql.RowDataPacket[]>('SELECT task_id, reward_score, reward_stones, completed_at FROM daily_task_progress WHERE user_id = ? AND task_date = CURRENT_DATE ORDER BY completed_at', [id])
      const milestones = await this.milestoneProgress(id, 'python-data-insight')
      const feynman = await this.feynmanProgress(id, 'python-data-insight')
      const codeReviews = await this.codeReviewProgress(id, 'python-data-insight')
      return { progress: progress[0], events, relations, daily, milestones, feynman, codeReviews }
    },
    async recordStoryEvent(id: string, seasonId: string, eventKey: string, payload: unknown, rewardScore = 0, rewardStones = 0) {
      const connection = await pool.getConnection()
      try {
        await connection.beginTransaction()
        const [result] = await connection.execute<mysql.ResultSetHeader>('INSERT IGNORE INTO story_events (user_id, season_id, event_key, payload_json) VALUES (?, ?, ?, ?)', [id, seasonId, eventKey, JSON.stringify(payload ?? {})])
        if (result.affectedRows && (rewardScore || rewardStones)) await connection.execute('UPDATE players SET score = score + ?, stones = stones + ? WHERE user_id = ?', [rewardScore, rewardStones, id])
        await connection.execute('INSERT IGNORE INTO story_progress (user_id, season_id) VALUES (?, ?)', [id, seasonId])
        await connection.commit()
        return Boolean(result.affectedRows)
      } catch (error) {
        await connection.rollback()
        throw error
      } finally {
        connection.release()
      }
    },
    async advanceStoryDay(id: string, seasonId: string, day: number, completed: boolean) {
      await pool.execute(`INSERT INTO story_progress (user_id, season_id, current_day, completed) VALUES (?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE current_day = GREATEST(current_day, VALUES(current_day)), completed = completed OR VALUES(completed)`, [id, seasonId, day, completed])
    },
    async completeStoryChapter(id: string, seasonId: string, chapterId: string, nextChapter: number, completed: boolean, rewardScore: number, rewardStones: number) {
      const connection = await pool.getConnection()
      try {
        await connection.beginTransaction()
        const eventKey = `chapter:${chapterId}:complete`
        const [result] = await connection.execute<mysql.ResultSetHeader>('INSERT IGNORE INTO story_events (user_id, season_id, event_key, payload_json) VALUES (?, ?, ?, JSON_OBJECT())', [id, seasonId, eventKey])
        if (result.affectedRows) {
          await connection.execute('UPDATE players SET score = score + ?, stones = stones + ? WHERE user_id = ?', [rewardScore, rewardStones, id])
          await connection.execute(`INSERT INTO story_progress (user_id, season_id, current_day, completed) VALUES (?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE current_day = GREATEST(current_day, VALUES(current_day)), completed = completed OR VALUES(completed)`, [id, seasonId, nextChapter, completed])
        }
        await connection.commit()
        return Boolean(result.affectedRows)
      } catch (error) {
        await connection.rollback()
        throw error
      } finally {
        connection.release()
      }
    },
    async changeNpcRelation(id: string, npcId: string, delta: number) {
      const safeDelta = Math.max(-3, Math.min(3, Math.trunc(delta)))
      await pool.execute(`INSERT INTO npc_relations (user_id, npc_id, relation_level) VALUES (?, ?, GREATEST(0, ?))
        ON DUPLICATE KEY UPDATE relation_level = LEAST(3, GREATEST(0, relation_level + ?))`, [id, npcId, safeDelta, safeDelta])
    },
    async completeDailyTask(id: string, taskId: string, rewardStones: number) {
      const connection = await pool.getConnection()
      try {
        await connection.beginTransaction()
        const [result] = await connection.execute<mysql.ResultSetHeader>('INSERT IGNORE INTO daily_task_progress (user_id, task_date, task_id, reward_score, reward_stones) VALUES (?, CURRENT_DATE, ?, 0, ?)', [id, taskId, rewardStones])
        if (result.affectedRows) await connection.execute('UPDATE players SET stones = stones + ? WHERE user_id = ?', [rewardStones, id])
        await connection.commit()
        return Boolean(result.affectedRows)
      } catch (error) {
        await connection.rollback()
        throw error
      } finally {
        connection.release()
      }
    },
    async recordWeeklySubmission(id: string, challengeId: string, weekKey: string, score: number, passed: boolean, durationMs: number | null, codeHash: string) {
      await pool.execute('INSERT INTO weekly_submissions (user_id, challenge_id, week_key, score, passed, duration_ms, code_hash) VALUES (?, ?, ?, ?, ?, ?, ?)', [id, challengeId, weekKey, score, passed, durationMs, codeHash])
    },
    async weeklyLeaderboard(challengeId: string, weekKey: string) {
      const [rows] = await pool.query<mysql.RowDataPacket[]>(`SELECT u.username AS name, p.realm, best.score, best.duration_ms, best.created_at
        FROM (SELECT user_id, MAX(score) AS score, MIN(duration_ms) AS duration_ms, MIN(created_at) AS created_at
          FROM weekly_submissions WHERE challenge_id = ? AND week_key = ? AND passed = TRUE GROUP BY user_id) best
        JOIN users u ON u.id = best.user_id JOIN players p ON p.user_id = best.user_id
        ORDER BY best.score DESC, best.duration_ms ASC, best.created_at ASC LIMIT 100`, [challengeId, weekKey])
      return rows
    },
    async rewardDuel(id: string, scoreReward: number, stoneReward: number) {
      await pool.execute('UPDATE players SET score = score + ?, stones = stones + ? WHERE user_id = ?', [scoreReward, stoneReward, id])
      return this.player(id)
    },
    async saveChat(channel: string, senderId: string, content: string, targetId?: string) {
      await pool.execute('INSERT INTO chat_messages (channel, sender_id, target_id, content) VALUES (?, ?, ?, ?)', [channel, senderId, targetId ?? null, content])
    },
    async isMuted(id: string) {
      const [rows] = await pool.query<mysql.RowDataPacket[]>('SELECT muted_until FROM users WHERE id = ? LIMIT 1', [id])
      const mutedUntil = rows[0]?.muted_until as Date | null | undefined
      return Boolean(mutedUntil && new Date(mutedUntil).getTime() > Date.now())
    },
    async isBlocked(ownerId: string, targetId: string) {
      const [rows] = await pool.query<mysql.RowDataPacket[]>('SELECT 1 FROM user_blocks WHERE owner_id = ? AND target_id = ? LIMIT 1', [ownerId, targetId])
      return rows.length > 0
    },
    async blockUser(ownerId: string, targetId: string) {
      await pool.execute('INSERT IGNORE INTO user_blocks (owner_id, target_id) VALUES (?, ?)', [ownerId, targetId])
    },
    async reportChat(reporterId: string, messageRef: string, reason: string) {
      await pool.execute('INSERT INTO chat_reports (reporter_id, message_ref, reason) VALUES (?, ?, ?)', [reporterId, messageRef, reason])
    },
    async muteUser(actorId: string, targetId: string, minutes: number, reason: string) {
      await pool.execute('UPDATE users SET muted_until = DATE_ADD(NOW(), INTERVAL ? MINUTE) WHERE id = ?', [minutes, targetId])
      await pool.execute("INSERT INTO moderation_actions (actor_id, target_id, action, reason) VALUES (?, ?, 'mute', ?)", [actorId, targetId, reason])
    },
    async recentChat() {
      const [rows] = await pool.query<mysql.RowDataPacket[]>('SELECT id, channel, sender_id, target_id, content, created_at FROM chat_messages ORDER BY id DESC LIMIT 200')
      return rows
    },
  }
}
