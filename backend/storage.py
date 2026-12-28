import sqlite3
import json
import os
import sys

# Check for DATABASE_URL environment variable (provided by Render/Neon)
DATABASE_URL = os.environ.get('DATABASE_URL')

# Database path for SQLite (fallback)
DB_PATH = os.environ.get('DATABASE_PATH', '/opt/render/project/data/progress.db')
if not os.path.exists(os.path.dirname(DB_PATH)):
    DB_PATH = "progress.db"

def get_db_connection():
    """Get database connection based on configuration"""
    if DATABASE_URL:
        try:
            import psycopg2
        except ImportError:
            print("ERROR: psycopg2 not installed! Install with: pip install psycopg2-binary")
            print("Falling back to SQLite (data will not persist on Render!)")
            conn = sqlite3.connect(DB_PATH)
            return conn, "sqlite"

        try:
            conn = psycopg2.connect(DATABASE_URL)
            print("Successfully connected to PostgreSQL database")
            return conn, "postgres"
        except Exception as e:
            print(f"Failed to connect to PostgreSQL: {e}")
            print("Falling back to SQLite (data will not persist on Render!)")
            conn = sqlite3.connect(DB_PATH)
            return conn, "sqlite"
    else:
        conn = sqlite3.connect(DB_PATH)
        return conn, "sqlite"

def init_db():
    """Initialize the database and create tables if they don't exist"""
    try:
        conn, db_type = get_db_connection()
        cursor = conn.cursor()

        print(f"Initializing database (type: {db_type})...")

        # Single-user study planner. Never expose journal data through /preferences.
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS study_workspace (
                id INTEGER PRIMARY KEY,
                revision BIGINT NOT NULL,
                mutation VARCHAR(80) NOT NULL,
                payload TEXT NOT NULL
            )
        """)

        # Create progress table
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS progress (
                key VARCHAR(255) PRIMARY KEY,
                completed INTEGER NOT NULL
            )
        ''')

        # Create completion_dates table (when a slot was marked done, "YYYY-MM-DD")
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS completion_dates (
                key VARCHAR(255) PRIMARY KEY,
                done_on VARCHAR(10) NOT NULL
            )
        ''')

        # Create preferences table
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS preferences (
                key VARCHAR(255) PRIMARY KEY,
                value TEXT
            )
        ''')

        # Create study_time table (pomodoro seconds per "date_slot" key)
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS study_time (
                key VARCHAR(255) PRIMARY KEY,
                seconds INTEGER NOT NULL
            )
        ''')

        # Create task_pages table (last page reached per "date_slot" key)
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS task_pages (
                key VARCHAR(255) PRIMARY KEY,
                page INTEGER NOT NULL
            )
        ''')

        # Create revisions table (spaced-repetition done flag per revision key)
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS revisions (
                key VARCHAR(255) PRIMARY KEY,
                done INTEGER NOT NULL
            )
        ''')

        # Create reviews table (SM-2 review state JSON per chapter slug)
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS reviews (
                key VARCHAR(255) PRIMARY KEY,
                state TEXT NOT NULL
            )
        ''')

        # Create confidence table (weak|medium|strong per chapter slug)
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS confidence (
                key VARCHAR(255) PRIMARY KEY,
                level TEXT NOT NULL
            )
        ''')

        conn.commit()
        conn.close()

        print(f"Database initialized successfully (type: {db_type})")

        # Migrate from old progress.json if it exists (only for SQLite local usually)
        if db_type == "sqlite":
            migrate_from_json()

    except Exception as e:
        print(f"Database initialization error: {e}")
        import traceback
        traceback.print_exc()

def migrate_from_json():
    """Migrate data from old progress.json file if it exists"""
    old_file = "progress.json"
    if os.path.exists(old_file):
        try:
            with open(old_file, "r") as f:
                old_data = json.load(f)
            
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute('SELECT COUNT(*) FROM progress')
            count = cursor.fetchone()[0]
            
            if count == 0 and old_data:
                print(f"Migrating {len(old_data)} entries from progress.json to database...")
                for key, completed in old_data.items():
                    cursor.execute(
                        'INSERT OR REPLACE INTO progress (key, completed) VALUES (?, ?)',
                        (key, 1 if completed else 0)
                    )
                conn.commit()
                print("Migration completed successfully!")
            
            conn.close()
        except (json.JSONDecodeError, Exception) as e:
            print(f"Migration from progress.json failed: {e}")

def load_progress():
    """Load all progress data from database"""
    try:
        conn, db_type = get_db_connection()
        cursor = conn.cursor()

        cursor.execute('SELECT key, completed FROM progress')
        rows = cursor.fetchall()

        conn.close()

        # Convert to dictionary with boolean values
        progress_data = {key: bool(completed) for key, completed in rows}
        print(f"Loaded {len(progress_data)} completion records from database (type: {db_type})")
        return progress_data
    except Exception as e:
        print(f"Database error in load_progress: {e}")
        import traceback
        traceback.print_exc()
        return {}

def save_progress(data):
    """Save progress data to database"""
    try:
        conn, db_type = get_db_connection()
        cursor = conn.cursor()

        # Clear existing data and insert new data
        # Note: In a real production app, we might want to UPSERT instead of DELETE ALL
        # but for this simple app, this is fine and ensures consistency
        cursor.execute('DELETE FROM progress')

        # Prepare query based on DB type
        if db_type == "postgres":
            placeholder = "%s"
        else:
            placeholder = "?"

        query = f'INSERT INTO progress (key, completed) VALUES ({placeholder}, {placeholder})'

        for key, completed in data.items():
            cursor.execute(query, (key, 1 if completed else 0))

        conn.commit()
        conn.close()
        print(f"Saved {len(data)} completion records to database (type: {db_type})")
    except Exception as e:
        print(f"Database error in save_progress: {e}")
        import traceback
        traceback.print_exc()

def load_completion_dates():
    """Load all completion-date records ({"date_slot": "YYYY-MM-DD"})"""
    try:
        conn, db_type = get_db_connection()
        cursor = conn.cursor()
        cursor.execute('SELECT key, done_on FROM completion_dates')
        rows = cursor.fetchall()
        conn.close()
        return {key: done_on for key, done_on in rows}
    except Exception as e:
        print(f"Database error in load_completion_dates: {e}")
        return {}

def set_completion_date(key, done_on):
    """Upsert the day a slot was marked complete; None clears the record
    (the slot was un-marked, so its completion day no longer means anything)."""
    try:
        conn, db_type = get_db_connection()
        cursor = conn.cursor()

        if done_on is None:
            placeholder = "%s" if db_type == "postgres" else "?"
            cursor.execute(f'DELETE FROM completion_dates WHERE key = {placeholder}', (key,))
        elif db_type == "postgres":
            cursor.execute('''
                INSERT INTO completion_dates (key, done_on) VALUES (%s, %s)
                ON CONFLICT (key) DO UPDATE SET done_on = EXCLUDED.done_on
            ''', (key, done_on))
        else:
            cursor.execute('INSERT OR REPLACE INTO completion_dates (key, done_on) VALUES (?, ?)', (key, done_on))

        conn.commit()
        conn.close()
    except Exception as e:
        print(f"Database error in set_completion_date: {e}")

def load_study_time():
    """Load all studied-seconds records ({"date_slot": seconds})"""
    try:
        conn, db_type = get_db_connection()
        cursor = conn.cursor()
        cursor.execute('SELECT key, seconds FROM study_time')
        rows = cursor.fetchall()
        conn.close()
        return {key: int(seconds) for key, seconds in rows}
    except Exception as e:
        print(f"Database error in load_study_time: {e}")
        return {}

def set_study_time(key, seconds):
    """Upsert studied seconds for a task — monotonic (never decreases), so a
    stale device syncing late can't erase time recorded elsewhere."""
    try:
        conn, db_type = get_db_connection()
        cursor = conn.cursor()

        if db_type == "postgres":
            cursor.execute('''
                INSERT INTO study_time (key, seconds) VALUES (%s, %s)
                ON CONFLICT (key) DO UPDATE
                SET seconds = GREATEST(study_time.seconds, EXCLUDED.seconds)
            ''', (key, seconds))
        else:
            cursor.execute('''
                INSERT INTO study_time (key, seconds) VALUES (?, ?)
                ON CONFLICT(key) DO UPDATE
                SET seconds = MAX(seconds, excluded.seconds)
            ''', (key, seconds))

        conn.commit()
        conn.close()
    except Exception as e:
        print(f"Database error in set_study_time: {e}")

def load_task_pages():
    """Load all last-page records ({"date_slot": page})"""
    try:
        conn, db_type = get_db_connection()
        cursor = conn.cursor()
        cursor.execute('SELECT key, page FROM task_pages')
        rows = cursor.fetchall()
        conn.close()
        return {key: int(page) for key, page in rows}
    except Exception as e:
        print(f"Database error in load_task_pages: {e}")
        return {}

def set_task_page(key, page, exact=False):
    """Upsert the last page reached for a task.

    Default is monotonic (never decreases) so a stale device syncing late can't
    rewind a page recorded elsewhere. `exact=True` overwrites — used when the
    user deliberately sets the page, including correcting it downwards."""
    try:
        conn, db_type = get_db_connection()
        cursor = conn.cursor()

        if db_type == "postgres":
            if exact:
                cursor.execute('''
                    INSERT INTO task_pages (key, page) VALUES (%s, %s)
                    ON CONFLICT (key) DO UPDATE SET page = EXCLUDED.page
                ''', (key, page))
            else:
                cursor.execute('''
                    INSERT INTO task_pages (key, page) VALUES (%s, %s)
                    ON CONFLICT (key) DO UPDATE
                    SET page = GREATEST(task_pages.page, EXCLUDED.page)
                ''', (key, page))
        else:
            if exact:
                cursor.execute('INSERT OR REPLACE INTO task_pages (key, page) VALUES (?, ?)', (key, page))
            else:
                cursor.execute('''
                    INSERT INTO task_pages (key, page) VALUES (?, ?)
                    ON CONFLICT(key) DO UPDATE
                    SET page = MAX(page, excluded.page)
                ''', (key, page))

        conn.commit()
        conn.close()
    except Exception as e:
        print(f"Database error in set_task_page: {e}")

def load_revisions():
    """Load all revision done-flags ({"key": bool})"""
    try:
        conn, db_type = get_db_connection()
        cursor = conn.cursor()
        cursor.execute('SELECT key, done FROM revisions')
        rows = cursor.fetchall()
        conn.close()
        return {key: bool(done) for key, done in rows}
    except Exception as e:
        print(f"Database error in load_revisions: {e}")
        return {}

def set_revision(key, done):
    """Upsert a revision done-flag — a plain overwrite (boolean, not monotonic)."""
    try:
        conn, db_type = get_db_connection()
        cursor = conn.cursor()

        if db_type == "postgres":
            cursor.execute('''
                INSERT INTO revisions (key, done) VALUES (%s, %s)
                ON CONFLICT (key) DO UPDATE SET done = EXCLUDED.done
            ''', (key, 1 if done else 0))
        else:
            cursor.execute(
                'INSERT OR REPLACE INTO revisions (key, done) VALUES (?, ?)',
                (key, 1 if done else 0),
            )

        conn.commit()
        conn.close()
    except Exception as e:
        print(f"Database error in set_revision: {e}")

def load_reviews():
    """Load all SM-2 review states ({"slug": {due, interval, ease, reps, ...}}).
    State is stored as a JSON blob per chapter slug; a corrupt row is skipped."""
    try:
        conn, db_type = get_db_connection()
        cursor = conn.cursor()
        cursor.execute('SELECT key, state FROM reviews')
        rows = cursor.fetchall()
        conn.close()
        out = {}
        for key, state in rows:
            try:
                out[key] = json.loads(state)
            except (json.JSONDecodeError, TypeError):
                continue
        return out
    except Exception as e:
        print(f"Database error in load_reviews: {e}")
        return {}

def set_review(key, state):
    """Upsert a chapter's review state — a plain overwrite (the client owns the
    SM-2 progression and always posts the full, current state)."""
    try:
        conn, db_type = get_db_connection()
        cursor = conn.cursor()
        blob = json.dumps(state)

        if db_type == "postgres":
            cursor.execute('''
                INSERT INTO reviews (key, state) VALUES (%s, %s)
                ON CONFLICT (key) DO UPDATE SET state = EXCLUDED.state
            ''', (key, blob))
        else:
            cursor.execute('INSERT OR REPLACE INTO reviews (key, state) VALUES (?, ?)', (key, blob))

        conn.commit()
        conn.close()
    except Exception as e:
        print(f"Database error in set_review: {e}")

def load_confidence():
    """Load all confidence levels ({"slug": "weak"|"medium"|"strong"})"""
    try:
        conn, db_type = get_db_connection()
        cursor = conn.cursor()
        cursor.execute('SELECT key, level FROM confidence')
        rows = cursor.fetchall()
        conn.close()
        return {key: level for key, level in rows}
    except Exception as e:
        print(f"Database error in load_confidence: {e}")
        return {}

def set_confidence(key, level):
    """Upsert a chapter's confidence level — a plain overwrite."""
    try:
        conn, db_type = get_db_connection()
        cursor = conn.cursor()

        if db_type == "postgres":
            cursor.execute('''
                INSERT INTO confidence (key, level) VALUES (%s, %s)
                ON CONFLICT (key) DO UPDATE SET level = EXCLUDED.level
            ''', (key, level))
        else:
            cursor.execute('INSERT OR REPLACE INTO confidence (key, level) VALUES (?, ?)', (key, level))

        conn.commit()
        conn.close()
    except Exception as e:
        print(f"Database error in set_confidence: {e}")

def get_preference(key, default=None):
    """Get a preference value by key"""
    try:
        conn, db_type = get_db_connection()
        cursor = conn.cursor()
        
        if db_type == "postgres":
             cursor.execute('SELECT value FROM preferences WHERE key = %s', (key,))
        else:
             cursor.execute('SELECT value FROM preferences WHERE key = ?', (key,))
             
        row = cursor.fetchone()
        conn.close()
        
        return row[0] if row else default
    except Exception as e:
        print(f"Database error in get_preference: {e}")
        return default

def set_preference(key, value):
    """Set a preference value"""
    try:
        conn, db_type = get_db_connection()
        cursor = conn.cursor()
        
        if db_type == "postgres":
            # UPSERT syntax for Postgres
            cursor.execute('''
                INSERT INTO preferences (key, value) VALUES (%s, %s)
                ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
            ''', (key, value))
        else:
            # UPSERT syntax for SQLite
            cursor.execute('INSERT OR REPLACE INTO preferences (key, value) VALUES (?, ?)', (key, value))
            
        conn.commit()
        conn.close()
    except Exception as e:
        print(f"Database error in set_preference: {e}")
