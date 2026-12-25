-- Huevify Supabase Database Schema
-- Run this SQL in your Supabase Project -> SQL Editor

-- 1. Releases Table
CREATE TABLE IF NOT EXISTS public.releases (
    id TEXT PRIMARY KEY,
    artist_id TEXT NOT NULL,
    artist_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING',
    submission_time TIMESTAMPTZ DEFAULT NOW(),
    deletion_requested BOOLEAN DEFAULT FALSE,
    title TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'Album',
    genre TEXT DEFAULT 'Various',
    label TEXT DEFAULT 'Independent',
    covers JSONB DEFAULT '[]'::jsonb,
    additional_main_artists JSONB DEFAULT '[]'::jsonb,
    tracks JSONB NOT NULL DEFAULT '[]'::jsonb,
    release_date TIMESTAMPTZ DEFAULT NOW(),
    release_time TEXT DEFAULT '',
    release_message TEXT DEFAULT '',
    is_announcement BOOLEAN DEFAULT FALSE,
    hide_track_metadata BOOLEAN DEFAULT FALSE,
    announcement_date TIMESTAMPTZ,
    announcement_time TEXT DEFAULT '',
    linked_announcement_id TEXT DEFAULT NULL,
    linked_release_id TEXT DEFAULT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Migration for releases table
ALTER TABLE public.releases ADD COLUMN IF NOT EXISTS release_time TEXT DEFAULT '';
ALTER TABLE public.releases ADD COLUMN IF NOT EXISTS is_announcement BOOLEAN DEFAULT FALSE;
ALTER TABLE public.releases ADD COLUMN IF NOT EXISTS hide_track_metadata BOOLEAN DEFAULT FALSE;
ALTER TABLE public.releases ADD COLUMN IF NOT EXISTS announcement_date TIMESTAMPTZ;
ALTER TABLE public.releases ADD COLUMN IF NOT EXISTS announcement_time TEXT DEFAULT '';
ALTER TABLE public.releases ADD COLUMN IF NOT EXISTS deletion_requested BOOLEAN DEFAULT FALSE;
ALTER TABLE public.releases ADD COLUMN IF NOT EXISTS additional_main_artists JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.releases ADD COLUMN IF NOT EXISTS linked_announcement_id TEXT DEFAULT NULL;
ALTER TABLE public.releases ADD COLUMN IF NOT EXISTS linked_release_id TEXT DEFAULT NULL;
ALTER TABLE public.releases ADD COLUMN IF NOT EXISTS cover_thumbs JSONB DEFAULT '[]'::jsonb;

-- 2. Artist Accounts Table
CREATE TABLE IF NOT EXISTS public.artist_accounts (
    id TEXT PRIMARY KEY,
    artist_name TEXT NOT NULL,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    avatar TEXT,
    avatar_thumb TEXT,
    bio TEXT,
    status TEXT NOT NULL DEFAULT 'APPROVED',
    artist_pick JSONB,
    is_verified BOOLEAN DEFAULT FALSE,
    verified_at TIMESTAMPTZ,
    verification_request_id TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Migration for artist_accounts table
ALTER TABLE public.artist_accounts ADD COLUMN IF NOT EXISTS is_verified BOOLEAN DEFAULT FALSE;
ALTER TABLE public.artist_accounts ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE public.artist_accounts ADD COLUMN IF NOT EXISTS verification_request_id TEXT;
ALTER TABLE public.artist_accounts ADD COLUMN IF NOT EXISTS avatar_thumb TEXT;

-- 3. Users Table
CREATE TABLE IF NOT EXISTS public.users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    display_name TEXT NOT NULL,
    avatar TEXT,
    avatar_thumb TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS avatar_thumb TEXT;

-- 4. Playlists Table
CREATE TABLE IF NOT EXISTS public.playlists (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    custom_cover TEXT,
    tracks JSONB DEFAULT '[]'::jsonb,
    is_system BOOLEAN DEFAULT FALSE,
    owner_id TEXT,
    is_public BOOLEAN DEFAULT FALSE,
    creator_name TEXT,
    creator_avatar TEXT,
    saved_by JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Migration for existing playlists tables if columns are missing
ALTER TABLE public.playlists ADD COLUMN IF NOT EXISTS custom_cover TEXT;
ALTER TABLE public.playlists ADD COLUMN IF NOT EXISTS owner_id TEXT;
ALTER TABLE public.playlists ADD COLUMN IF NOT EXISTS is_public BOOLEAN DEFAULT FALSE;
ALTER TABLE public.playlists ADD COLUMN IF NOT EXISTS creator_name TEXT;
ALTER TABLE public.playlists ADD COLUMN IF NOT EXISTS creator_avatar TEXT;
ALTER TABLE public.playlists ADD COLUMN IF NOT EXISTS saved_by JSONB DEFAULT '[]'::jsonb;

-- 5. User Preferences Table (Likes, Follows, History, Settings)
CREATE TABLE IF NOT EXISTS public.user_preferences (
    user_id TEXT PRIMARY KEY,
    liked_tracks JSONB DEFAULT '[]'::jsonb,
    liked_album_ids JSONB DEFAULT '[]'::jsonb,
    followed_artists JSONB DEFAULT '[]'::jsonb,
    blocked_artists JSONB DEFAULT '[]'::jsonb,
    blocked_tracks JSONB DEFAULT '[]'::jsonb,
    recently_played JSONB DEFAULT '[]'::jsonb,
    settings JSONB DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Track Plays & Analytics Table
CREATE TABLE IF NOT EXISTS public.track_plays (
    track_id TEXT PRIMARY KEY,
    plays BIGINT DEFAULT 0,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Atomic RPC function for incrementing track plays using GREATEST(db, client_base) + increment
CREATE OR REPLACE FUNCTION public.increment_track_play(
    p_track_id TEXT,
    p_increment_by BIGINT DEFAULT 1,
    p_current_base_plays BIGINT DEFAULT 0
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_safe_increment BIGINT := GREATEST(0, COALESCE(p_increment_by, 1));
    v_safe_base BIGINT := GREATEST(0, COALESCE(p_current_base_plays, 0));
    v_new_plays BIGINT;
BEGIN
    IF p_track_id IS NULL OR BTRIM(p_track_id) = '' THEN
        RETURN NULL;
    END IF;

    INSERT INTO public.track_plays (track_id, plays, updated_at)
    VALUES (p_track_id, v_safe_base + v_safe_increment, NOW())
    ON CONFLICT (track_id) DO UPDATE
    SET
        plays = GREATEST(COALESCE(public.track_plays.plays, 0), v_safe_base) + v_safe_increment,
        updated_at = NOW()
    RETURNING plays INTO v_new_plays;

    RETURN v_new_plays;
END;
$$;

GRANT EXECUTE ON FUNCTION public.increment_track_play(TEXT, BIGINT, BIGINT) TO anon, authenticated, service_role;

-- 7. Daily Chart Table
CREATE TABLE IF NOT EXISTS public.daily_chart (
    track_id TEXT PRIMARY KEY,
    track_data JSONB NOT NULL,
    daily_plays BIGINT DEFAULT 0,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7b. Weekly Chart Table
CREATE TABLE IF NOT EXISTS public.weekly_chart (
    track_id TEXT PRIMARY KEY,
    track_data JSONB NOT NULL,
    weekly_plays BIGINT DEFAULT 0,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. Profile Edit Requests Table
CREATE TABLE IF NOT EXISTS public.profile_edit_requests (
    id TEXT PRIMARY KEY,
    artist_id TEXT NOT NULL,
    artist_name TEXT NOT NULL,
    new_avatar TEXT,
    new_bio TEXT,
    new_artist_pick JSONB,
    status TEXT NOT NULL DEFAULT 'PENDING',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 9. Moderator Accounts Table
CREATE TABLE IF NOT EXISTS public.moderator_accounts (
    username TEXT PRIMARY KEY,
    password TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 10. Release Drafts Table
CREATE TABLE IF NOT EXISTS public.release_drafts (
    id TEXT PRIMARY KEY,
    artist_id TEXT NOT NULL,
    artist_name TEXT,
    title TEXT,
    type TEXT DEFAULT 'Single',
    genre TEXT DEFAULT 'Pop',
    label TEXT,
    covers JSONB DEFAULT '[]'::jsonb,
    additional_main_artists JSONB DEFAULT '[]'::jsonb,
    tracks JSONB DEFAULT '[]'::jsonb,
    release_date TEXT,
    release_time TEXT,
    release_message TEXT,
    last_saved TIMESTAMPTZ DEFAULT NOW(),
    step INT DEFAULT 1,
    is_editing_original_id TEXT,
    is_announcement BOOLEAN DEFAULT FALSE,
    hide_track_metadata BOOLEAN DEFAULT FALSE,
    announcement_date TEXT,
    announcement_time TEXT,
    linked_announcement_id TEXT DEFAULT NULL,
    linked_release_id TEXT DEFAULT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Migration for release_drafts table
ALTER TABLE public.release_drafts ADD COLUMN IF NOT EXISTS is_announcement BOOLEAN DEFAULT FALSE;
ALTER TABLE public.release_drafts ADD COLUMN IF NOT EXISTS hide_track_metadata BOOLEAN DEFAULT FALSE;
ALTER TABLE public.release_drafts ADD COLUMN IF NOT EXISTS announcement_date TEXT;
ALTER TABLE public.release_drafts ADD COLUMN IF NOT EXISTS announcement_time TEXT;
ALTER TABLE public.release_drafts ADD COLUMN IF NOT EXISTS is_editing_original_id TEXT;
ALTER TABLE public.release_drafts ADD COLUMN IF NOT EXISTS additional_main_artists JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.release_drafts ADD COLUMN IF NOT EXISTS linked_announcement_id TEXT DEFAULT NULL;
ALTER TABLE public.release_drafts ADD COLUMN IF NOT EXISTS linked_release_id TEXT DEFAULT NULL;

-- Migration for user_preferences table
ALTER TABLE public.user_preferences ADD COLUMN IF NOT EXISTS liked_tracks JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.user_preferences ADD COLUMN IF NOT EXISTS blocked_artists JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.user_preferences ADD COLUMN IF NOT EXISTS blocked_tracks JSONB DEFAULT '[]'::jsonb;

-- 11. Track Play Logs (Detailed play event log for real-time daily chart analytics)
CREATE TABLE IF NOT EXISTS public.track_play_logs (
    id TEXT PRIMARY KEY,
    track_id TEXT NOT NULL,
    user_id TEXT DEFAULT 'anonymous',
    plays BIGINT DEFAULT 1,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 12. Artist Verification Requests Table
CREATE TABLE IF NOT EXISTS public.artist_verification_requests (
    id TEXT PRIMARY KEY,
    artist_id TEXT NOT NULL,
    artist_name TEXT NOT NULL,
    applicant_role TEXT NOT NULL DEFAULT 'ARTIST',
    artist_name_check TEXT NOT NULL,
    proof_method TEXT NOT NULL DEFAULT 'SOCIAL',
    social_link TEXT,
    verification_code TEXT,
    telegram_username TEXT,
    other_proof_text TEXT,
    additional_info TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING',
    submitted_at TIMESTAMPTZ DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ,
    rejected_at TIMESTAMPTZ,
    rejection_reason TEXT,
    criteria_snapshot JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Migration for artist_verification_requests
ALTER TABLE public.artist_verification_requests ADD COLUMN IF NOT EXISTS proof_method TEXT DEFAULT 'SOCIAL';
ALTER TABLE public.artist_verification_requests ADD COLUMN IF NOT EXISTS verification_code TEXT;
ALTER TABLE public.artist_verification_requests ADD COLUMN IF NOT EXISTS criteria_snapshot JSONB DEFAULT '{}'::jsonb;

-- 13. Catalog Change Log (Incremental Sync + Cross-Session Hard Delete Propagation)
CREATE TABLE IF NOT EXISTS public.catalog_change_log (
    event_id BIGSERIAL PRIMARY KEY,
    entity_type TEXT NOT NULL, -- 'release' | 'playlist' | 'artist'
    entity_id TEXT NOT NULL,
    op TEXT NOT NULL,          -- 'INSERT' | 'UPDATE' | 'DELETE'
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Pending Media Deletions (Retry queue for physical deletion in Supabase Storage / Filebase)
CREATE TABLE IF NOT EXISTS public.pending_media_deletions (
    id TEXT PRIMARY KEY,
    storage_type TEXT NOT NULL, -- 'supabase' | 'filebase'
    object_key TEXT NOT NULL,
    url TEXT,
    attempts INT NOT NULL DEFAULT 0,
    last_error TEXT,
    next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_releases_status_date ON public.releases (status, release_date DESC);
CREATE INDEX IF NOT EXISTS idx_releases_artist_id ON public.releases (artist_id);
CREATE INDEX IF NOT EXISTS idx_release_drafts_artist_saved ON public.release_drafts (artist_id, last_saved DESC);
CREATE INDEX IF NOT EXISTS idx_track_play_logs_track_created ON public.track_play_logs (track_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_track_play_logs_created ON public.track_play_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_track_play_logs_user_created ON public.track_play_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_playlists_owner_public ON public.playlists (owner_id, is_public);
CREATE INDEX IF NOT EXISTS idx_profile_edit_requests_status ON public.profile_edit_requests (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_artist_verif_artist_status ON public.artist_verification_requests (artist_id, status);
CREATE INDEX IF NOT EXISTS idx_artist_accounts_status ON public.artist_accounts (status);
CREATE INDEX IF NOT EXISTS idx_catalog_change_log_created ON public.catalog_change_log (created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pending_media_unique_key ON public.pending_media_deletions (storage_type, object_key);
CREATE INDEX IF NOT EXISTS idx_pending_media_retry ON public.pending_media_deletions (next_retry_at ASC);

-- Enable Row Level Security (RLS)
ALTER TABLE public.releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artist_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moderator_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_plays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_chart ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weekly_chart ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_edit_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.release_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_play_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artist_verification_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_change_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pending_media_deletions ENABLE ROW LEVEL SECURITY;

-- Allow public read & write for app prototype clients with anon key
DO $$ 
BEGIN
    DROP POLICY IF EXISTS "Public access releases" ON public.releases;
    CREATE POLICY "Public access releases" ON public.releases FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access artist_accounts" ON public.artist_accounts;
    CREATE POLICY "Public access artist_accounts" ON public.artist_accounts FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access users" ON public.users;
    CREATE POLICY "Public access users" ON public.users FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access moderator_accounts" ON public.moderator_accounts;
    CREATE POLICY "Public access moderator_accounts" ON public.moderator_accounts FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access playlists" ON public.playlists;
    CREATE POLICY "Public access playlists" ON public.playlists FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access user_preferences" ON public.user_preferences;
    CREATE POLICY "Public access user_preferences" ON public.user_preferences FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access track_plays" ON public.track_plays;
    CREATE POLICY "Public access track_plays" ON public.track_plays FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access daily_chart" ON public.daily_chart;
    CREATE POLICY "Public access daily_chart" ON public.daily_chart FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access weekly_chart" ON public.weekly_chart;
    CREATE POLICY "Public access weekly_chart" ON public.weekly_chart FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access profile_edit_requests" ON public.profile_edit_requests;
    CREATE POLICY "Public access profile_edit_requests" ON public.profile_edit_requests FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access release_drafts" ON public.release_drafts;
    CREATE POLICY "Public access release_drafts" ON public.release_drafts FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access track_play_logs" ON public.track_play_logs;
    CREATE POLICY "Public access track_play_logs" ON public.track_play_logs FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access artist_verification_requests" ON public.artist_verification_requests;
    CREATE POLICY "Public access artist_verification_requests" ON public.artist_verification_requests FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access catalog_change_log" ON public.catalog_change_log;
    CREATE POLICY "Public access catalog_change_log" ON public.catalog_change_log FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access pending_media_deletions" ON public.pending_media_deletions;
    CREATE POLICY "Public access pending_media_deletions" ON public.pending_media_deletions FOR ALL USING (true) WITH CHECK (true);
END $$;

-- Automatic Triggers for catalog_change_log (Hard Delete / Insert / Update without soft-delete flags)
CREATE OR REPLACE FUNCTION public.fn_log_catalog_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_entity_type TEXT := COALESCE(TG_ARGV[0], TG_TABLE_NAME);
    v_entity_id TEXT;
    v_event_id BIGINT;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_entity_id := OLD.id;
    ELSE
        v_entity_id := NEW.id;
    END IF;

    INSERT INTO public.catalog_change_log (entity_type, entity_id, op, created_at)
    VALUES (v_entity_type, v_entity_id, TG_OP, NOW())
    RETURNING event_id INTO v_event_id;

    -- Periodically prune log entries older than 30 days (preserving recent 5000 events)
    IF (v_event_id % 100) = 0 THEN
        DELETE FROM public.catalog_change_log
        WHERE created_at < NOW() - INTERVAL '30 days'
          AND event_id < (v_event_id - 5000);
    END IF;

    RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_log_releases_change ON public.releases;
CREATE TRIGGER trg_log_releases_change
    AFTER INSERT OR UPDATE OR DELETE ON public.releases
    FOR EACH ROW EXECUTE FUNCTION public.fn_log_catalog_change('release');

DROP TRIGGER IF EXISTS trg_log_playlists_change ON public.playlists;
CREATE TRIGGER trg_log_playlists_change
    AFTER INSERT OR UPDATE OR DELETE ON public.playlists
    FOR EACH ROW EXECUTE FUNCTION public.fn_log_catalog_change('playlist');

DROP TRIGGER IF EXISTS trg_log_artists_change ON public.artist_accounts;
CREATE TRIGGER trg_log_artists_change
    AFTER INSERT OR UPDATE OR DELETE ON public.artist_accounts
    FOR EACH ROW EXECUTE FUNCTION public.fn_log_catalog_change('artist');

-- Credential-safe Authentication RPCs (never expose password columns to public fetches)
CREATE OR REPLACE FUNCTION public.verify_user_login(
    p_username TEXT,
    p_password TEXT
)
RETURNS TABLE (
    id TEXT,
    username TEXT,
    display_name TEXT,
    avatar TEXT,
    avatar_thumb TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT u.id, u.username, u.display_name, u.avatar, u.avatar_thumb
    FROM public.users u
    WHERE LOWER(BTRIM(u.username)) = LOWER(BTRIM(p_username))
      AND u.password = p_password
    LIMIT 1;
$$;
GRANT EXECUTE ON FUNCTION public.verify_user_login(TEXT, TEXT) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.check_username_exists(p_username TEXT)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS(
        SELECT 1 FROM public.users u WHERE LOWER(BTRIM(u.username)) = LOWER(BTRIM(p_username))
    );
$$;
GRANT EXECUTE ON FUNCTION public.check_username_exists(TEXT) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.verify_artist_login(
    p_username TEXT,
    p_password TEXT
)
RETURNS TABLE (
    id TEXT,
    artist_name TEXT,
    username TEXT,
    avatar TEXT,
    avatar_thumb TEXT,
    bio TEXT,
    status TEXT,
    artist_pick JSONB,
    is_verified BOOLEAN,
    verified_at TIMESTAMPTZ,
    verification_request_id TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        a.id, a.artist_name, a.username, a.avatar, a.avatar_thumb, a.bio,
        a.status, a.artist_pick, a.is_verified, a.verified_at, a.verification_request_id
    FROM public.artist_accounts a
    WHERE LOWER(BTRIM(a.username)) = LOWER(BTRIM(p_username))
      AND BTRIM(a.password) = BTRIM(p_password)
    LIMIT 1;
$$;
GRANT EXECUTE ON FUNCTION public.verify_artist_login(TEXT, TEXT) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.verify_moderator_login(
    p_username TEXT,
    p_password TEXT
)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS(
        SELECT 1 FROM public.moderator_accounts m
        WHERE m.username = p_username AND m.password = p_password
    );
$$;
GRANT EXECUTE ON FUNCTION public.verify_moderator_login(TEXT, TEXT) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.check_moderator_exists()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS(SELECT 1 FROM public.moderator_accounts);
$$;
GRANT EXECUTE ON FUNCTION public.check_moderator_exists() TO anon, authenticated, service_role;

-- Lightweight Releases RPC: strips heavy lyrics & syncedLyrics JSONB fields server-side
CREATE OR REPLACE FUNCTION public.fetch_releases_slim(p_ids TEXT[] DEFAULT NULL)
RETURNS TABLE (
    id TEXT,
    artist_id TEXT,
    artist_name TEXT,
    status TEXT,
    submission_time TIMESTAMPTZ,
    deletion_requested BOOLEAN,
    title TEXT,
    type TEXT,
    genre TEXT,
    label TEXT,
    covers JSONB,
    cover_thumbs JSONB,
    additional_main_artists JSONB,
    tracks JSONB,
    release_date TIMESTAMPTZ,
    release_time TEXT,
    release_message TEXT,
    is_announcement BOOLEAN,
    hide_track_metadata BOOLEAN,
    announcement_date TIMESTAMPTZ,
    announcement_time TEXT,
    linked_announcement_id TEXT,
    linked_release_id TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        r.id,
        r.artist_id,
        r.artist_name,
        r.status,
        r.submission_time,
        r.deletion_requested,
        r.title,
        r.type,
        r.genre,
        r.label,
        r.covers,
        COALESCE(r.cover_thumbs, '[]'::jsonb),
        r.additional_main_artists,
        COALESCE(
            (
                SELECT jsonb_agg(trk - 'lyrics' - 'syncedLyrics')
                FROM jsonb_array_elements(COALESCE(r.tracks, '[]'::jsonb)) AS trk
            ),
            '[]'::jsonb
        ) AS tracks,
        r.release_date,
        r.release_time,
        r.release_message,
        r.is_announcement,
        r.hide_track_metadata,
        r.announcement_date,
        r.announcement_time,
        r.linked_announcement_id,
        r.linked_release_id
    FROM public.releases r
    WHERE (p_ids IS NULL OR r.id = ANY(p_ids));
$$;
GRANT EXECUTE ON FUNCTION public.fetch_releases_slim(TEXT[]) TO anon, authenticated, service_role;

-- Server-side Play Log Aggregations (dramatically shrinks Egress for Home 14d & Daily Charts)
CREATE OR REPLACE FUNCTION public.fetch_daily_plays_since(p_since TIMESTAMPTZ)
RETURNS TABLE (track_id TEXT, total_plays BIGINT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT l.track_id, COALESCE(SUM(l.plays), 0)::BIGINT AS total_plays
    FROM public.track_play_logs l
    WHERE l.created_at >= p_since
    GROUP BY l.track_id;
$$;
GRANT EXECUTE ON FUNCTION public.fetch_daily_plays_since(TIMESTAMPTZ) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fetch_daily_plays_range(p_from TIMESTAMPTZ, p_to TIMESTAMPTZ)
RETURNS TABLE (track_id TEXT, total_plays BIGINT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    WITH ranked_logs AS (
        SELECT
            l.track_id,
            COALESCE(l.user_id, 'anonymous') AS uid,
            COALESCE(l.plays, 1) AS plays,
            ROW_NUMBER() OVER (PARTITION BY l.track_id, COALESCE(l.user_id, 'anonymous') ORDER BY l.created_at ASC) AS rn
        FROM public.track_play_logs l
        WHERE l.created_at >= p_from AND l.created_at < p_to
    )
    SELECT track_id, COALESCE(SUM(plays), 0)::BIGINT AS total_plays
    FROM ranked_logs
    WHERE rn <= 20
    GROUP BY track_id;
$$;
GRANT EXECUTE ON FUNCTION public.fetch_daily_plays_range(TIMESTAMPTZ, TIMESTAMPTZ) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fetch_weekly_plays_range(p_from TIMESTAMPTZ, p_to TIMESTAMPTZ)
RETURNS TABLE (track_id TEXT, total_plays BIGINT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    WITH ranked_logs AS (
        SELECT
            l.track_id,
            COALESCE(l.user_id, 'anonymous') AS uid,
            ((l.created_at AT TIME ZONE 'UTC') - INTERVAL '18 hours')::DATE AS chart_day,
            COALESCE(l.plays, 1) AS plays,
            ROW_NUMBER() OVER (
                PARTITION BY l.track_id, COALESCE(l.user_id, 'anonymous'), ((l.created_at AT TIME ZONE 'UTC') - INTERVAL '18 hours')::DATE
                ORDER BY l.created_at ASC
            ) AS rn
        FROM public.track_play_logs l
        WHERE l.created_at >= p_from AND l.created_at < p_to
    )
    SELECT track_id, COALESCE(SUM(plays), 0)::BIGINT AS total_plays
    FROM ranked_logs
    WHERE rn <= 20
    GROUP BY track_id;
$$;
GRANT EXECUTE ON FUNCTION public.fetch_weekly_plays_range(TIMESTAMPTZ, TIMESTAMPTZ) TO anon, authenticated, service_role;

-- Enable Realtime publication ONLY for ArtistHub / Moderation tables (avoid broadcasting global plays/playlists/logs to all clients)
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'playlists',
        'moderator_accounts',
        'track_plays',
        'track_play_logs',
        'daily_chart',
        'weekly_chart',
        'catalog_change_log'
    ]
    LOOP
        BEGIN
            EXECUTE format('ALTER PUBLICATION supabase_realtime DROP TABLE public.%I', tbl);
        EXCEPTION WHEN undefined_object OR undefined_table THEN
            NULL;
        WHEN others THEN
            NULL;
        END;
    END LOOP;

    FOREACH tbl IN ARRAY ARRAY[
        'releases',
        'artist_accounts',
        'release_drafts',
        'profile_edit_requests',
        'artist_verification_requests'
    ]
    LOOP
        BEGIN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
        EXCEPTION WHEN duplicate_object THEN
            NULL;
        END;
    END LOOP;
END $$;

-- ==============================================================================
-- 9. STORAGE BUCKET CONFIGURATION ('media')
-- Holds audio files (.mp3, .wav, .flac), album/single covers, avatars, and playlist art
-- ==============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('media', 'media', true, 104857600, NULL)
ON CONFLICT (id) DO UPDATE SET public = true;

DO $$ 
BEGIN
    DROP POLICY IF EXISTS "Allow media insert" ON storage.objects;
    DROP POLICY IF EXISTS "Allow media select" ON storage.objects;
    DROP POLICY IF EXISTS "Allow media update" ON storage.objects;
    DROP POLICY IF EXISTS "Allow media delete" ON storage.objects;

    CREATE POLICY "Allow media insert" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'media');
    CREATE POLICY "Allow media select" ON storage.objects FOR SELECT USING (bucket_id = 'media');
    CREATE POLICY "Allow media update" ON storage.objects FOR UPDATE USING (bucket_id = 'media') WITH CHECK (bucket_id = 'media');
    CREATE POLICY "Allow media delete" ON storage.objects FOR DELETE USING (bucket_id = 'media');
END $$;

-- ==============================================================================
-- 10. HUEVIFY WRAPPED 2026 (LISTENER EDITION) TABLES & RPCS
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.wrapped_listener_results (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    year INT NOT NULL DEFAULT 2026,
    sound_status TEXT,
    summary_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    completed_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (user_id, year)
);

CREATE TABLE IF NOT EXISTS public.wrapped_soundtrack (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    year INT NOT NULL DEFAULT 2026,
    snippets JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (user_id, year)
);

CREATE TABLE IF NOT EXISTS public.wrapped_listener_playlists (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    year INT NOT NULL DEFAULT 2026,
    playlist_id TEXT NOT NULL,
    track_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (user_id, year)
);

CREATE INDEX IF NOT EXISTS idx_wrapped_results_user_year ON public.wrapped_listener_results (user_id, year);
CREATE INDEX IF NOT EXISTS idx_wrapped_results_status ON public.wrapped_listener_results (year, sound_status);

ALTER TABLE public.wrapped_listener_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wrapped_soundtrack ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wrapped_listener_playlists ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    DROP POLICY IF EXISTS "Public access wrapped_listener_results" ON public.wrapped_listener_results;
    CREATE POLICY "Public access wrapped_listener_results" ON public.wrapped_listener_results FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access wrapped_soundtrack" ON public.wrapped_soundtrack;
    CREATE POLICY "Public access wrapped_soundtrack" ON public.wrapped_soundtrack FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access wrapped_listener_playlists" ON public.wrapped_listener_playlists;
    CREATE POLICY "Public access wrapped_listener_playlists" ON public.wrapped_listener_playlists FOR ALL USING (true) WITH CHECK (true);
END $$;

CREATE OR REPLACE FUNCTION public.fetch_wrapped_2026_cohort_stats()
RETURNS TABLE (sound_status TEXT, listener_count BIGINT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT r.sound_status, COUNT(*)::BIGINT AS listener_count
    FROM public.wrapped_listener_results r
    WHERE r.year = 2026 AND r.sound_status IS NOT NULL
    GROUP BY r.sound_status;
$$;
GRANT EXECUTE ON FUNCTION public.fetch_wrapped_2026_cohort_stats() TO anon, authenticated, service_role;

-- ==============================================================================
-- 11. HUEVIFY EDITORIAL PLAYLISTS & ARTIST SUBMISSIONS
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.editorial_playlists (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    max_tracks INT NOT NULL DEFAULT 15,
    track_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    accent_theme TEXT NOT NULL DEFAULT 'top_hits',
    display_order INT NOT NULL DEFAULT 1,
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO public.editorial_playlists (id, slug, name, description, max_tracks, track_ids, accent_theme, display_order)
VALUES
    ('editorial_todays_top_hits', 'todays-top-hits', 'Today''s Top Hits', 'Главные треки прямо сейчас', 15, '[]'::jsonb, 'top_hits', 1),
    ('editorial_the_fresh', 'the-fresh', 'The Fresh', 'Новые релизы и свежие имена', 10, '[]'::jsonb, 'fresh', 2),
    ('editorial_rap_hits', 'rap-hits', 'Rap Hits', 'Главные рэп и хип-хоп треки', 15, '[]'::jsonb, 'rap', 3),
    ('editorial_pop_hits', 'pop-hits', 'Pop Hits', 'Лучшие поп-хиты Huevify', 15, '[]'::jsonb, 'pop', 4),
    ('editorial_late_night_vibes', 'late-night-vibes', 'Late Night Vibes', 'Вечерний плейлист для поздних поездок', 15, '[]'::jsonb, 'late_night', 5)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.editorial_playlist_submissions (
    id TEXT PRIMARY KEY,
    playlist_id TEXT NOT NULL REFERENCES public.editorial_playlists(id) ON DELETE CASCADE,
    artist_id TEXT NOT NULL,
    artist_name TEXT NOT NULL,
    release_id TEXT NOT NULL,
    release_title TEXT NOT NULL,
    track_id TEXT NOT NULL,
    track_title TEXT NOT NULL,
    track_hueq TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING',
    artist_seen_decision BOOLEAN NOT NULL DEFAULT FALSE,
    rejection_reason TEXT,
    submitted_at TIMESTAMPTZ DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_editorial_sub_playlist_status ON public.editorial_playlist_submissions (playlist_id, status);
CREATE INDEX IF NOT EXISTS idx_editorial_sub_artist ON public.editorial_playlist_submissions (artist_id, submitted_at DESC);

ALTER TABLE public.editorial_playlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.editorial_playlist_submissions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    DROP POLICY IF EXISTS "Public access editorial_playlists" ON public.editorial_playlists;
    CREATE POLICY "Public access editorial_playlists" ON public.editorial_playlists FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access editorial_playlist_submissions" ON public.editorial_playlist_submissions;
    CREATE POLICY "Public access editorial_playlist_submissions" ON public.editorial_playlist_submissions FOR ALL USING (true) WITH CHECK (true);
END $$;

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'editorial_playlists',
        'editorial_playlist_submissions'
    ]
    LOOP
        BEGIN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
        EXCEPTION WHEN duplicate_object THEN
            NULL;
        WHEN undefined_object THEN
            NULL;
        END;
    END LOOP;
END $$;

-- ==============================================================================
-- 12. USER ACCOUNT VERIFICATION & STREAMING RESTRICTIONS
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.user_verifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    display_name TEXT NOT NULL,
    avatar TEXT,
    telegram_username TEXT NOT NULL,
    device_count INT NOT NULL DEFAULT 1 CHECK (device_count >= 1),
    account_created_at TIMESTAMPTZ NOT NULL,
    listening_history JSONB NOT NULL DEFAULT '[]'::jsonb,
    rules_accepted BOOLEAN NOT NULL DEFAULT TRUE,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'IN_REVIEW', 'APPROVED', 'REJECTED')),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ,
    rejected_at TIMESTAMPTZ,
    rejection_reason TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_verifications_user_id ON public.user_verifications (user_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_verifications_status ON public.user_verifications (status, submitted_at DESC);

CREATE TABLE IF NOT EXISTS public.user_stream_restrictions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    display_name TEXT NOT NULL,
    reason TEXT NOT NULL,
    duration_label TEXT NOT NULL,
    restricted_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    restricted_until TIMESTAMPTZ NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by TEXT,
    lifted_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_stream_restrictions_user_active ON public.user_stream_restrictions (user_id, is_active, restricted_until DESC);

ALTER TABLE public.user_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_stream_restrictions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    DROP POLICY IF EXISTS "Public access user_verifications" ON public.user_verifications;
    CREATE POLICY "Public access user_verifications" ON public.user_verifications FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access user_stream_restrictions" ON public.user_stream_restrictions;
    CREATE POLICY "Public access user_stream_restrictions" ON public.user_stream_restrictions FOR ALL USING (true) WITH CHECK (true);
END $$;

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'user_verifications',
        'user_stream_restrictions'
    ]
    LOOP
        BEGIN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
        EXCEPTION WHEN duplicate_object THEN
            NULL;
        WHEN undefined_object THEN
            NULL;
        END;
    END LOOP;
END $$;