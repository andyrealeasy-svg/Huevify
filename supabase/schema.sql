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

-- 2. Artist Accounts Table
CREATE TABLE IF NOT EXISTS public.artist_accounts (
    id TEXT PRIMARY KEY,
    artist_name TEXT NOT NULL,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    avatar TEXT,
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

-- 3. Users Table
CREATE TABLE IF NOT EXISTS public.users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    display_name TEXT NOT NULL,
    avatar TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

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

-- Enable Row Level Security (RLS)
ALTER TABLE public.releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artist_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moderator_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_plays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_chart ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_edit_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.release_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.track_play_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artist_verification_requests ENABLE ROW LEVEL SECURITY;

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

    DROP POLICY IF EXISTS "Public access profile_edit_requests" ON public.profile_edit_requests;
    CREATE POLICY "Public access profile_edit_requests" ON public.profile_edit_requests FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access release_drafts" ON public.release_drafts;
    CREATE POLICY "Public access release_drafts" ON public.release_drafts FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access track_play_logs" ON public.track_play_logs;
    CREATE POLICY "Public access track_play_logs" ON public.track_play_logs FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Public access artist_verification_requests" ON public.artist_verification_requests;
    CREATE POLICY "Public access artist_verification_requests" ON public.artist_verification_requests FOR ALL USING (true) WITH CHECK (true);
END $$;

-- Enable Realtime publication for tables
ALTER PUBLICATION supabase_realtime ADD TABLE public.releases;
ALTER PUBLICATION supabase_realtime ADD TABLE public.playlists;
ALTER PUBLICATION supabase_realtime ADD TABLE public.artist_accounts;
ALTER PUBLICATION supabase_realtime ADD TABLE public.moderator_accounts;
ALTER PUBLICATION supabase_realtime ADD TABLE public.release_drafts;
ALTER PUBLICATION supabase_realtime ADD TABLE public.track_plays;
ALTER PUBLICATION supabase_realtime ADD TABLE public.track_play_logs;
ALTER PUBLICATION supabase_realtime ADD TABLE public.daily_chart;
ALTER PUBLICATION supabase_realtime ADD TABLE public.profile_edit_requests;
ALTER PUBLICATION supabase_realtime ADD TABLE public.artist_verification_requests;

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
