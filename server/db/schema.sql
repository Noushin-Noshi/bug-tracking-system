CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    is_verified BOOLEAN DEFAULT TRUE,
    is_active BOOLEAN DEFAULT TRUE,
    language VARCHAR(5) DEFAULT 'en',
    profile_visibility VARCHAR(10) DEFAULT 'private',
    points INT DEFAULT 0,
    level INT DEFAULT 1,
    streak_days INT DEFAULT 0,
    last_activity_date DATE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE projects (
    id SERIAL PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    description TEXT,
    owner_id INT REFERENCES users(id),
    public_display BOOLEAN DEFAULT TRUE,
    gamification_enabled BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE memberships (
    id SERIAL PRIMARY KEY,
    user_id INT REFERENCES users(id) ON DELETE CASCADE,
    project_id INT REFERENCES projects(id) ON DELETE CASCADE,
    role VARCHAR(30) CHECK (role IN ('Administrator', 'Project Manager', 'Developer', 'Reporter')),
    UNIQUE(user_id, project_id)
);

CREATE TABLE bugs (
    id SERIAL PRIMARY KEY,
    project_id INT REFERENCES projects(id) ON DELETE CASCADE,
    project_bug_number INT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    steps_to_reproduce TEXT,
    expected_result TEXT,
    actual_result TEXT,
    module VARCHAR(100) NOT NULL,
    category VARCHAR(50) DEFAULT 'General',
    severity VARCHAR(20) CHECK (severity IN ('Critical', 'High', 'Medium', 'Low')),
    priority VARCHAR(20) DEFAULT 'Normal' CHECK (priority IN ('Urgent', 'High', 'Normal', 'Low')),
    state VARCHAR(30) DEFAULT 'Open' CHECK (state IN ('Open', 'Assigned', 'In Progress', 'Fixed', 'Verified', 'Closed', 'Reopened', 'Needs Information')),
    reporter_id INT REFERENCES users(id),
    assignee_id INT REFERENCES users(id),
    verified_by INT REFERENCES users(id),
    due_date TIMESTAMP,
    commit_ref VARCHAR(100),
    environment_context JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE bug_history (
    id SERIAL PRIMARY KEY,
    bug_id INT REFERENCES bugs(id) ON DELETE CASCADE,
    user_id INT REFERENCES users(id),
    field_changed VARCHAR(50),
    old_value TEXT,
    new_value TEXT,
    changed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE comments (
    id SERIAL PRIMARY KEY,
    bug_id INT REFERENCES bugs(id) ON DELETE CASCADE,
    author_id INT REFERENCES users(id),
    text TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE attachments (
    id SERIAL PRIMARY KEY,
    bug_id INT REFERENCES bugs(id) ON DELETE CASCADE,
    file_name VARCHAR(255),
    file_type VARCHAR(50),
    file_size INT,
    file_url TEXT
);

CREATE TABLE badges (
    id SERIAL PRIMARY KEY,
    user_id INT REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL,
    awarded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, name)
);

CREATE TABLE point_records (
    id SERIAL PRIMARY KEY,
    user_id INT REFERENCES users(id),
    bug_id INT REFERENCES bugs(id),
    points INT NOT NULL,
    reason VARCHAR(150),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, bug_id, reason)
);

CREATE TABLE notifications (
    id SERIAL PRIMARY KEY,
    user_id INT REFERENCES users(id),
    message TEXT NOT NULL,
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);