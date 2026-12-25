import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Track, Playlist, Album, ViewState, PlayMode, User, AppSettings, DailyChartTrack, WeeklyChartTrack, ChartRankChange, ArtistAccount, ReleaseRequest, ProfileEditRequest, ModeratorAccount, AppNotification, UserStreamRecord, ArtistVerificationRequest, Wrapped2026Summary, EditorialPlaylist, EditorialPlaylistSubmission, FirstTrack2027Record, UserVerificationRequest, UserVerificationStatus, UserListeningHistoryEntry, UserStreamRestriction, PublicUserSummary } from '../types';
import { generateInitialData, StorageService } from '../services/data';
import { isTestTrack, isTestAlbum, isTestArtist } from '../services/storage';
import { SupabaseService, isSupabaseConfigured } from '../services/supabase';
import { getTelegramStartParam, decodeTelegramStartParam } from '../utils/telegramShare.ts';
import { extractReleaseDateParts, getReleaseTimestamp, getCurrentQuarterHourSlotMs, getNextQuarterHourSlotMs, getLocalDateKey, getLocalDayStartMs, getNextLocalMidnightMs, getGlobalNowMs, isGlobalTimeSynced, syncGlobalServerTime, subscribeGlobalTimeSync } from '../utils/dateUtils.ts';
import { computeWrapped2026Summary, isWrapped2026SummaryFinalized, WRAPPED_DATA_VERSION, WRAPPED_PERIOD_END_ISO, WRAPPED_PERIOD_START_ISO, WrappedPlayLogEvent } from '../utils/wrapped2026.ts';
import { DEFAULT_EDITORIAL_PLAYLISTS, normalizeEditorialPlaylists, checkReleaseBlockedInPlaylist, getTrackReleaseKeys } from '../utils/editorialPlaylists.ts';
import { LibraryLoadingScreen } from '../components/Skeleton.tsx';
import { extractColorFromImage, getCachedColor } from '../utils/colorExtractor.ts';

export interface RecentContextItem {
  type: 'ALBUM' | 'PLAYLIST';
  id: string;
  timestamp: number;
}

export interface ShareModalData {
  isOpen: boolean;
  type: 'ALBUM' | 'ARTIST';
  title: string;
  subtitle: string;
  cover: string;
  album?: any;
  artistName?: string;
}

export type StatsLoadStatus = 'loading' | 'ready' | 'error';

interface ArtistStats {
  monthlyPlays: number;
  globalRank: number;
  status: StatsLoadStatus;
}

const comparePlaylistsById = (left: Playlist, right: Playlist) => left.id.localeCompare(right.id);
const migrateLegacyPlaylistTracks = (playlists: Playlist[], tracks: Track[]): Playlist[] => {
  if (playlists.length === 0 || tracks.length === 0) return playlists;

  const trackIdByLegacyId = new Map<string, string>();
  tracks.forEach(track => {
    (track.legacyIds || []).forEach(legacyId => trackIdByLegacyId.set(legacyId, track.id));
  });
  if (trackIdByLegacyId.size === 0) return playlists;

  return playlists.map(playlist => {
    const migratedTrackIds = Array.from(new Set(playlist.tracks.map(id => trackIdByLegacyId.get(id) || id)));
    if (
      migratedTrackIds.length === playlist.tracks.length &&
      migratedTrackIds.every((id, index) => id === playlist.tracks[index])
    ) {
      return playlist;
    }
    return { ...playlist, tracks: migratedTrackIds };
  });
};
const MONTHLY_PLAY_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const MONTHLY_PLAY_CACHE_KEY = 'huevify_monthly_track_plays_v2';
const TRACK_PLAYS_SYNC_AT_KEY = 'huevify_sync_track_plays_at_v2';
const TRACK_PLAYS_CURSOR_KEY = 'huevify_track_plays_cursor_v2';
const TRACK_PLAY_LOG_OUTAGE_START = Date.UTC(2026, 10, 21);
const TRACK_PLAY_LOG_OUTAGE_END = Date.UTC(2026, 11, 10);

interface CachedMonthlyTrackPlays {
  cachedAt: number;
  plays: Record<string, number>;
}

const isTrackPlayLogOutage = (timestamp: number): boolean =>
  timestamp >= TRACK_PLAY_LOG_OUTAGE_START && timestamp < TRACK_PLAY_LOG_OUTAGE_END;

const getMonthlyPlayWindowStart = (now: number): number => {
  const calendarStart = now - MONTHLY_PLAY_WINDOW_MS;
  const overlapStart = Math.max(calendarStart, TRACK_PLAY_LOG_OUTAGE_START);
  const overlapEnd = Math.min(now, TRACK_PLAY_LOG_OUTAGE_END);
  const excludedDuration = Math.max(0, overlapEnd - overlapStart);
  return calendarStart - excludedDuration;
};

const getLocalMonthlyTrackPlays = (): Record<string, number> => {
  const cutoff = getMonthlyPlayWindowStart(Date.now());
  const logs = StorageService.load<Array<{ trackId: string; plays: number; timestamp: number }>>('huevify_play_logs', []);
  const monthlyPlays: Record<string, number> = {};
  logs.forEach(log => {
    if (!log.trackId || log.timestamp < cutoff || isTrackPlayLogOutage(log.timestamp)) return;
    monthlyPlays[log.trackId] = (monthlyPlays[log.trackId] || 0) + (Number(log.plays) || 1);
  });
  return monthlyPlays;
};

const samePlaylistList = (left: Playlist[], right: Playlist[]) =>
  left.length === right.length && left.every((playlist, index) => {
    const other = right[index];
    return playlist.id === other.id &&
      playlist.name === other.name &&
      playlist.description === other.description &&
      playlist.customCover === other.customCover &&
      playlist.isSystem === other.isSystem &&
      playlist.ownerId === other.ownerId &&
      playlist.isPublic === other.isPublic &&
      playlist.creatorName === other.creatorName &&
      playlist.creatorAvatar === other.creatorAvatar &&
      playlist.tracks.length === other.tracks.length &&
      playlist.tracks.every((trackId, trackIndex) => trackId === other.tracks[trackIndex]) &&
      (playlist.savedBy || []).length === (other.savedBy || []).length &&
      (playlist.savedBy || []).every((userId, userIndex) => userId === (other.savedBy || [])[userIndex]);
  });

const TRANSLATIONS: Record<string, Record<string, string>> = {
  English: {
    home: "Home",
    search: "Search",
    library: "Your Library",
    createPlaylist: "Create Playlist",
    likedSongs: "Liked Songs",
    viewProfile: "View Profile",
    greeting_morning: "Good morning",
    greeting_afternoon: "Good afternoon",
    greeting_evening: "Good evening",
    recForYou: "Recommended for you",
    dailyTop: "Huevify Daily Top 25",
    weeklyTop: "Huevify Weekly Top 25",
    showAll: "Show All",
    latestReleases: "Latest Releases",
    popularAlbums: "Popular Albums",
    topArtists: "Top Artists",
    updating: "Chart data updating...",
    plays: "plays",
    dailyPlays: "daily plays",
    perWeek: "per week",
    artist: "Artist",
    artists: "Artists",
    songs: "Songs",
    albums: "Albums",
    album: "Album",
    playlists: "Playlists",
    publicPlaylists: "Public Playlists",
    noResults: "No results found for",
    popularReleases: "Popular Releases",
    allTracks: "All Tracks",
    searchPlaceholder: "What do you want to listen to?",
    playlist: "Playlist",
    system: "System",
    by: "By",
    you: "You",
    released: "Released",
    min: "min",
    chooseCover: "Choose Album Cover",
    select: "SELECT",
    changeCover: "CHANGE COVER",
    editPlaylist: "Edit Playlist",
    deletePlaylist: "Delete Playlist",
    deletePhoto: "Remove photo",
    uploading: "Uploading...",
    removeFromLibrary: "Remove from Library",
    addToLibrary: "Add to Library",
    emptyLiked: "Songs you like will appear here",
    saveSongsMsg: "Save songs by tapping the heart icon.",
    returnHome: "Return Home",
    notFound: "Playlist not found",
    artistPick: "Artist Pick",
    postedBy: "Posted By",
    latestRelease: "Latest Release",
    popular: "Popular",
    popularTwoWeeks: "Last 2 weeks",
    discography: "Discography",
    seeAllDiscography: "Show all",
    allReleases: "All",
    single: "Single",
    singles: "Singles",
    singlesAndEPs: "Singles & EPs",
    appearsOn: "Appears On",
    trackOne: "track",
    tracksCount: "tracks",
    noAppearsOn: "No appearances found",
    about: "About",
    inTheWorld: "in the world",
    registeredArtist: "Registered Artist",
    verifiedArtist: "Verified Artist",
    following: "Following",
    follow: "Follow",
    monthlyPlays: "monthly plays",
    loginTo: "Log in to Huevify",
    signupFree: "Sign up for free",
    login: "Log In",
    signup: "Sign Up",
    username: "Username",
    password: "Password",
    passwordOptional: "Leave blank to keep current password",
    confirmPassword: "Confirm Password",
    displayName: "Display Name",
    upload: "UPLOAD",
    cancel: "Cancel",
    invalidCreds: "Invalid username or password",
    fillAll: "Please fill in all fields",
    passMismatch: "Passwords do not match",
    userTaken: "Username already taken",
    editProfile: "Edit Profile",
    appSettings: "App Settings",
    forArtists: "Huevify For Artists",
    logout: "Log out",
    saveChanges: "Save Changes",
    accentColor: "Accent Color",
    language: "Language",
    playbackContent: "Playback & Content",
    allowExplicit: "Allow Explicit Content",
    hideExplicit: "Turn off to hide explicit tracks",
    autoPlay: "Auto-play",
    crossfade: "Crossfade",
    crossfadeDesc: "Seamless transition between tracks by fading volume",
    crossfadeEnable: "Enable Crossfade",
    crossfadeDuration: "Crossfade Duration",
    secondsShort: "s",
    appearanceStyle: "Appearance & Style",
    liquidGlassNav: "Liquid Glass",
    liquidGlassNavDesc: "Pure liquid glass refraction for the bottom navigation bar",
    classicNav: "Classic Style",
    liquidGlassStyle: "Liquid Glass",
    newYearTheme: "New Year theme",
    newYearThemeDesc: "Snowfall and festive player decor",
    playlistName: "Playlist Name",
    description: "Description",
    choosePhoto: "Choose Photo",
    edit: "Edit",
    publicPlaylist: "Public Playlist",
    publicDesc: "Anyone can search for and add this playlist.",
    save: "Save",
    deleteLibTitle: "Delete from Library?",
    deleteLibMsg: "This will delete",
    delete: "Delete",
    addToPlaylist: "Add to Playlist",
    newPlaylist: "New Playlist",
    recentlyPlayed: "Recently Played",
    dailyMix: "Daily Mix",
    dailyMixDesc: "20 tracks updated daily at 00:00 based on your genres, artists, and liked songs",
    dailyMixLabel: "Made for you • 20 tracks",
    selectTrack: "Select a track to start listening",
    nowPlaying: "Now Playing",
    artistDash: "Artist Dashboard",
    modDash: "Moderator Dashboard",
    uploadNew: "Upload New Release",
    uploadRelease: "Upload Release",
    manageReleases: "Manage Releases",
    manageTracks: "Manage Test Tracks",
    artistCreds: "Artist Credentials",
    pendingArtists: "Pending Artists",
    pendingReleases: "Pending Releases",
    profileEdits: "Profile Edits",
    myReleases: "My Releases",
    releaseTitle: "Release Title",
    primaryArtist: "Primary Artist",
    recordLabel: "Record Label",
    releaseDate: "Release Date",
    releaseTime: "Release Time",
    msgToMods: "Message to Moderators",
    submitRelease: "Submit Release",
    updateRelease: "Update Release",
    step1: "Step 1: Release Info",
    step2: "Step 2: Tracks",
    step3: "Step 3: Schedule",
    addTrack: "Add Track (Upload Audio)",
    addByHueq: "Add by HUEQ",
    enterHueqCode: "Enter HUEQ code",
    findAndAddTrack: "Find and Add Track",
    hueqPlaceholder: "Enter HUEQ code (e.g. 123AB4)...",
    trackNotFoundByHueq: "Track with this HUEQ code was not found",
    trackAddedByHueq: "Track added by HUEQ",
    searchByHueqDesc: "Import an existing track without re-uploading the audio file.",
    trackTitle: "Track Title",
    explicit: "Explicit",
    explicitShort: "E",
    back: "Back",
    next: "Next",
    approve: "Approve",
    reject: "Reject",
    deleteReq: "DELETE REQ",
    confirmDelete: "Confirm Delete",
    rejectDel: "Reject Del",
    status: "Status",
    type: "Type",
    date: "Date",
    actions: "Actions",
    noReleases: "No releases yet.",
    noTracks: "No tracks yet.",
    changePass: "Change Password",
    newPass: "New Password",
    updatePass: "Update Password",
    bio: "Artist Bio",
    submitChanges: "Submit Changes",
    searchTrackAlbum: "Search for a track or album...",
    noPending: "No pending requests",
    welcomeBack: "Welcome back!",
    regSent: "Registration sent for approval.",
    usernameTaken: "Username taken",
    modExists: "Moderator already exists",
    artistAccDeleted: "Artist account deleted (Access Revoked). Artist content remains live.",
    passChanged: "Password changed successfully.",
    releaseDeleted: "Release deleted from drafts.",
    releaseSubmitted: "Release submitted!",
    profileUpdateSent: "Profile update sent for moderation approval.",
    deletionRequested: "Deletion requested. Pending moderator approval.",
    trackLevelArtist: "Additional Main Artists",
    artistNameReq: "Artist Name is required for Moderator uploads.",
    completeFields: "Please complete all required fields (Title, Type, Genre, Covers)",
    addOneTrack: "Please add at least one track.",
    specifyDate: "Please specify Release Date and Time.",
    releaseUpdated: "Release updated successfully.",
    trackDeleted: "Test track deleted.",
    legacyHidden: "Legacy release hidden from platform.",
    deletionRejected: "Deletion rejected. Release remains live.",
    releaseRejected: "Release rejected.",
    trackNote: "Note:",
    tracksLower: "tracks",
    huevifyDesc: "Millions of songs. Free on Huevify.",
    searchToFind: "Search to find content.",
    chartDesc: "Most played tracks in the last 24h. Updates at 21:00 UTC+3.",
    chartCyclePendingTitle: "Daily Cycle in Progress",
    chartCyclePendingDesc: "Listens for the current 24-hour cycle are being tracked. Top 25 updates automatically at 21:00 UTC+3.",
    weeklyChartDesc: "Most played tracks of the week. Updates every Thursday at 21:00 UTC+3.",
    weeklyChartCyclePendingTitle: "Weekly Cycle in Progress",
    weeklyChartCyclePendingDesc: "Listens for the current week are being tracked. Weekly Top 25 updates every Thursday at 21:00 UTC+3.",
    genre_Pop: "Pop",
    genre_RapHipHop: "Rap/Hip-Hop",
    genre_RnB: "R&B",
    genre_ElectronicDance: "Electronic/Dance",
    discoverBest: "Discover the best",
    genreSuffix: "tracks and releases.",
    otherYears: "Other",
    saveDraft: "Save to Draft",
    draftSaved: "Release draft saved successfully.",
    drafts: "Drafts",
    draftsDesc: "Unpublished release drafts",
    noDrafts: "No saved drafts.",
    continueDraft: "Continue",
    deleteDraft: "Delete Draft",
    draftDeleted: "Draft deleted.",
    resumeDraftPrompt: "You have an unsaved draft. Resume working on it?",
    resume: "Resume",
    discardDraft: "Discard Draft",
    expectedRelease: "Expected Release"
  },
  Russian: {
    home: "Главная",
    search: "Поиск",
    library: "Моя медиатека",
    createPlaylist: "Создать плейлист",
    likedSongs: "Любимые треки",
    viewProfile: "Профиль",
    greeting_morning: "Доброе утро",
    greeting_afternoon: "Добрый день",
    greeting_evening: "Добрый вечер",
    recForYou: "Рекомендовано для вас",
    dailyTop: "Huevify Daily Top 25",
    weeklyTop: "Huevify Weekly Top 25",
    showAll: "Показать все",
    latestReleases: "Новые релизы",
    popularAlbums: "Популярные альбомы",
    topArtists: "Топ артистов",
    updating: "Обновление чарта...",
    plays: "прослушиваний",
    dailyPlays: "прослушиваний за день",
    perWeek: "за неделю",
    artist: "Артист",
    artists: "Артисты",
    songs: "Треки",
    albums: "Альбомы",
    album: "Альбом",
    playlists: "Плейлисты",
    publicPlaylists: "Плейлисты пользователей",
    noResults: "Ничего не найдено по запросу",
    popularReleases: "Популярные релизы",
    allTracks: "Все треки",
    searchPlaceholder: "Что хотите послушать?",
    playlist: "Плейлист",
    system: "Система",
    by: "От",
    you: "Вы",
    released: "Дата выхода",
    min: "мин",
    chooseCover: "Выберите обложку",
    select: "ВЫБРАТЬ",
    changeCover: "ИЗМЕНИТЬ",
    editPlaylist: "Изменить плейлист",
    deletePlaylist: "Удалить плейлист",
    deletePhoto: "Удалить фото",
    uploading: "Загрузка...",
    removeFromLibrary: "Удалить из медиатеки",
    addToLibrary: "Добавить в медиатеку",
    emptyLiked: "Здесь будут ваши любимые треки",
    saveSongsMsg: "Сохраняйте треки, нажимая на сердечко.",
    returnHome: "На главную",
    notFound: "Плейлист не найден",
    artistPick: "Выбор артиста",
    postedBy: "Опубликовано",
    latestRelease: "Последний релиз",
    popular: "Популярное",
    popularTwoWeeks: "За 2 недели",
    discography: "Дискография",
    seeAllDiscography: "Показать все",
    allReleases: "Все",
    single: "Сингл",
    singles: "Синглы",
    singlesAndEPs: "Синглы и мини-альбомы",
    appearsOn: "Участие в релизах",
    trackOne: "трек",
    tracksCount: "треков",
    noAppearsOn: "Участий в релизах пока нет",
    about: "Об исполнителе",
    inTheWorld: "в мире",
    registeredArtist: "Зарегистрированный артист",
    verifiedArtist: "Подтвержденный артист",
    following: "Вы подписаны",
    follow: "Подписаться",
    monthlyPlays: "прослушиваний за месяц",
    loginTo: "Войти в Huevify",
    signupFree: "Регистрация",
    login: "Войти",
    signup: "Зарегистрироваться",
    username: "Имя пользователя",
    password: "Пароль",
    passwordOptional: "Оставьте пустым, чтобы не менять пароль",
    confirmPassword: "Повторите пароль",
    displayName: "Отображаемое имя",
    upload: "ЗАГРУЗИТЬ",
    cancel: "Отмена",
    invalidCreds: "Неверное имя пользователя или пароль",
    fillAll: "Заполните все поля",
    passMismatch: "Пароли не совпадают",
    userTaken: "Имя пользователя занято",
    editProfile: "Редактировать профиль",
    appSettings: "Настройки",
    forArtists: "Huevify For Artists",
    logout: "Выйти",
    saveChanges: "Сохранить",
    accentColor: "Цвет акцента",
    language: "Язык",
    playbackContent: "Воспроизведение и контент",
    allowExplicit: "Контент 18+",
    hideExplicit: "Выключите, чтобы скрыть Explicit треки",
    autoPlay: "Автовоспроизведение",
    crossfade: "Плавный переход",
    crossfadeDesc: "Бесшовный переход между треками с затуханием и нарастанием громкости",
    crossfadeEnable: "Включить плавный переход",
    crossfadeDuration: "Длительность перехода",
    secondsShort: "с",
    appearanceStyle: "Внешний вид и оформление",
    liquidGlassNav: "Жидкое стекло (Liquid Glass)",
    liquidGlassNavDesc: "Эффект чистого жидкого стекла для панели навигации",
    classicNav: "Классический стиль",
    liquidGlassStyle: "Жидкое стекло",
    newYearTheme: "Новогоднее оформление",
    newYearThemeDesc: "Снег и праздничный декор на плеере",
    playlistName: "Название плейлиста",
    description: "Описание",
    choosePhoto: "Выберите фото",
    edit: "Изменить",
    publicPlaylist: "Публичный плейлист",
    publicDesc: "Любой сможет найти и добавить этот плейлист.",
    save: "Сохранить",
    deleteLibTitle: "Удалить из медиатеки?",
    deleteLibMsg: "Это действие удалит",
    delete: "Удалить",
    addToPlaylist: "Добавить в плейлист",
    newPlaylist: "Новый плейлист",
    recentlyPlayed: "Недавно прослушано",
    dailyMix: "Микс дня",
    dailyMixDesc: "20 треков на основе ваших жанров, артистов и любимых треков",
    dailyMixLabel: "Собрано для вас • 20 треков",
    selectTrack: "Выберите трек, чтобы начать прослушивание",
    nowPlaying: "Сейчас играет",
    artistDash: "Кабинет Артиста",
    modDash: "Кабинет Модератора",
    uploadNew: "Загрузить релиз",
    uploadRelease: "Загрузить",
    manageReleases: "Управление релизами",
    manageTracks: "Тестовые треки",
    artistCreds: "Доступы артистов",
    pendingArtists: "Заявки артистов",
    pendingReleases: "Ожидают релиза",
    profileEdits: "Изменения профиля",
    myReleases: "Мои релизы",
    releaseTitle: "Название релиза",
    primaryArtist: "Основной артист",
    recordLabel: "Лейбл",
    releaseDate: "Дата релиза",
    releaseTime: "Время релиза",
    msgToMods: "Сообщение модераторам",
    submitRelease: "Отправить релиз",
    updateRelease: "Обновить релиз",
    step1: "Шаг 1: Информация",
    step2: "Шаг 2: Треки",
    step3: "Шаг 3: Расписание",
    addTrack: "Добавить трек (Аудиофайл)",
    addByHueq: "Добавить по HUEQ",
    enterHueqCode: "Введите HUEQ код",
    findAndAddTrack: "Найти и добавить трек",
    hueqPlaceholder: "Введите HUEQ код (например, 123AB4)...",
    trackNotFoundByHueq: "Трек с таким HUEQ кодом не найден",
    trackAddedByHueq: "Трек добавлен по HUEQ",
    searchByHueqDesc: "Импорт существующего трека без повторной загрузки аудиофайла.",
    trackTitle: "Название трека",
    explicit: "Explicit (18+)",
    explicitShort: "E",
    back: "Назад",
    next: "Далее",
    approve: "Принять",
    reject: "Отклонить",
    deleteReq: "ЗАПРОС УДАЛЕНИЯ",
    confirmDelete: "Удалить",
    rejectDel: "Отмена уд.",
    status: "Статус",
    type: "Тип",
    date: "Дата",
    actions: "Действия",
    noReleases: "Релизов пока нет.",
    noTracks: "Треков пока нет.",
    changePass: "Сменить пароль",
    newPass: "Новый пароль",
    updatePass: "Обновить пароль",
    bio: "Биография",
    submitChanges: "Отправить изменения",
    searchTrackAlbum: "Поиск трека или альбома...",
    noPending: "Нет ожидающих заявок",
    welcomeBack: "С возвращением!",
    regSent: "Заявка отправлена на модерацию.",
    usernameTaken: "Имя пользователя занято",
    modExists: "Модератор уже существует",
    artistAccDeleted: "Аккаунт артиста удален. Контент остался на площадке.",
    passChanged: "Пароль успешно изменен.",
    releaseDeleted: "Релиз удален из черновиков.",
    releaseSubmitted: "Релиз отправлен!",
    profileUpdateSent: "Обновление профиля отправлено на модерацию.",
    deletionRequested: "Запрос на удаление отправлен модератору.",
    trackLevelArtist: "Доп. артисты",
    artistNameReq: "Имя артиста обязательно для модератора.",
    completeFields: "Заполните обязательные поля (Название, Тип, Жанр, Обложка)",
    addOneTrack: "Добавьте хотя бы один трек.",
    specifyDate: "Укажите дату и время релиза.",
    releaseUpdated: "Релиз успешно обновлен.",
    trackDeleted: "Тестовый трек удален.",
    legacyHidden: "Старый релиз скрыт с платформы.",
    deletionRejected: "Удаление отменено. Релиз остается.",
    releaseRejected: "Релиз отклонен.",
    trackNote: "Прим:",
    tracksLower: "треков",
    huevifyDesc: "Миллионы треков. Бесплатно на Huevify.",
    searchToFind: "Используйте поиск.",
    chartDesc: "Самые популярные треки за 24 часа. Обновляется в 21:00 UTC+3.",
    chartCyclePendingTitle: "Суточный учёт в процессе",
    chartCyclePendingDesc: "Прослушивания за текущие сутки фиксируются. Обновление и публикация Top 25 происходят каждый день ровно в 21:00 UTC+3.",
    weeklyChartDesc: "Самые популярные треки за неделю. Обновляется каждый четверг в 21:00 UTC+3.",
    weeklyChartCyclePendingTitle: "Недельный учёт в процессе",
    weeklyChartCyclePendingDesc: "Прослушивания за текущую неделю фиксируются. Обновление Huevify Weekly Top 25 происходит каждый четверг в 21:00 UTC+3.",
    genre_Pop: "Поп",
    genre_RapHipHop: "Рэп/Хип-Хоп",
    genre_RnB: "РнБ",
    genre_ElectronicDance: "Электроника",
    discoverBest: "Лучшие треки и релизы в жанре",
    genreSuffix: "",
    otherYears: "Другие",
    saveDraft: "Сохранить в черновик",
    draftSaved: "Черновик релиза сохранён.",
    drafts: "Черновики",
    draftsDesc: "Неопубликованные черновики релизов",
    noDrafts: "Нет сохранённых черновиков.",
    continueDraft: "Продолжить",
    deleteDraft: "Удалить черновик",
    draftDeleted: "Черновик удалён.",
    resumeDraftPrompt: "У вас есть несохранённый черновик. Хотите продолжить работу над ним?",
    resume: "Продолжить",
    discardDraft: "Сбросить черновик",
    expectedRelease: "Ожидаемый релиз"
  }
};

// Perceptual volume converter: human hearing perceives sound pressure logarithmically.
// Using a quadratic power curve (x²) maps linear slider movement to perceptually uniform loudness,
// eliminating the abrupt jump between 0% and 5% while ensuring distinct volume shifts above 70%.
export const toAudioVolume = (sliderVal: number): number => {
  const v = Math.max(0, Math.min(1, sliderVal));
  return Math.round(Math.pow(v, 2) * 10000) / 10000;
};

interface StoreContextType {
  // Translations
  t: (key: string, defaultText?: string) => string;

  // Auth
  currentUser: User | null;
  login: (username: string, pass: string) => Promise<boolean> | boolean;
  register: (user: Omit<User, 'id'>) => Promise<boolean> | boolean;
  logout: () => void;
  updateUserProfile: (data: Partial<User>) => { success: boolean; message?: string };
  
  // Settings
  appSettings: AppSettings;
  updateSettings: (settings: Partial<AppSettings>) => void;

  tracks: Track[];
  albums: Album[];
  playlists: Playlist[]; 
  likedPlaylistId: string; // Helper for dynamic ID
  recommendations: Track[];
  dailyMix: Track[];
  recentlyPlayed: Track[];
  recentContexts: RecentContextItem[];
  followedArtists: string[];
  blockedArtists: string[];
  blockedTrackIds: string[];
  userListeningHistory: Array<{ trackId: string; timestamp: number }>;
  dailyDateKey: string;
  currentTrack: Track | null;
  setCurrentTrack: React.Dispatch<React.SetStateAction<Track | null>>;
  setTracks: React.Dispatch<React.SetStateAction<Track[]>>;
  isPlaying: boolean;
  playMode: PlayMode;
  isShuffle: boolean;
  volume: number;
  progress: number;
  duration: number;
  view: ViewState;
  
  // Notification
  notifications: AppNotification[];
  showNotification: (message: string, type?: 'error' | 'success' | 'info') => void;
  dismissNotification: (id: string) => void;

  // Daily & Weekly Charts
  dailyChart: DailyChartTrack[];
  weeklyChart: WeeklyChartTrack[];
  trackPlaysStatus: StatsLoadStatus;
  
  // Cover Management
  getAlbumCover: (albumId: string) => string;
  getTrackCover: (track: Track, explicitAlbumId?: string) => string;
  getArtistAvatar: (artistName: string) => string | undefined;
  changeAlbumCover: (albumId: string, index: number) => void;

  // Artist Hub / Moderation
  isArtistHubOpen: boolean;
  setArtistHubOpen: (isOpen: boolean) => void;
  currentArtist: ArtistAccount | null;
  currentModerator: ModeratorAccount | null;
  
  artistAccounts: ArtistAccount[];
  releaseRequests: ReleaseRequest[];
  profileEditRequests: ProfileEditRequest[];
  
  hasModerator: boolean;
  existingArtists: string[];
  
  // Artist Actions
  registerArtist: (data: Omit<ArtistAccount, 'id' | 'status'>) => Promise<{ success: boolean, message?: string }> | { success: boolean, message?: string };
  registerModerator: (data: ModeratorAccount) => Promise<{ success: boolean, message?: string }> | { success: boolean, message?: string };
  loginArtistOrMod: (username: string, pass: string, type: 'ARTIST' | 'MODERATOR') => Promise<{ success: boolean, message?: string }> | { success: boolean, message?: string };
  logoutArtistHub: () => void;
  submitRelease: (
      release: Omit<ReleaseRequest, 'id' | 'status' | 'artistId' | 'artistName' | 'submissionTime'>,
      overrideArtist?: { artistId: string, artistName: string }
  ) => void;
  updateReleaseRequest: (id: string, data: Partial<ReleaseRequest>) => boolean;
  submitProfileEdit: (edit: Omit<ProfileEditRequest, 'id' | 'status' | 'artistId' | 'artistName'>) => void;
  deleteRelease: (releaseId: string) => void | Promise<void>;
  completeAnnouncementTransition: (announcementAlbumId: string, targetAlbumId?: string) => void;
  deleteLegacyTrack: (trackId: string) => void; // New function for root structure
  deleteArtistAccount: (artistId: string) => void;
  changeArtistPassword: (newPass: string) => void;
  changeModeratorPassword: (newPass: string) => void;
  reloadArtistAndModerationData: () => Promise<void>;
  
  // Mod Actions
  approveArtist: (id: string) => void;
  rejectArtist: (id: string) => void;
  approveRelease: (id: string) => void;
  rejectRelease: (id: string) => void;
  approveProfileEdit: (id: string) => void;
  rejectProfileEdit: (id: string) => void;

  // Artist Verification System
  verificationRequests: ArtistVerificationRequest[];
  submitVerificationRequest: (req: Omit<ArtistVerificationRequest, 'id' | 'status' | 'submittedAt'>) => Promise<boolean>;
  startReviewVerificationRequest: (id: string) => Promise<void>;
  approveVerificationRequest: (id: string) => Promise<void>;
  rejectVerificationRequest: (id: string, reason?: string) => Promise<void>;
  getArtistVerificationCriteria: (artistName: string) => {
    monthlyPlays: number;
    playsTarget: number;
    isPlaysMet: boolean;
    approvedReleasesCount: number;
    releasesTarget: number;
    isReleasesMet: boolean;
    uniqueListeners: number;
    listenersTarget: number;
    isListenersMet: boolean;
    hasAvatar: boolean;
    hasBio: boolean;
    isProfileMet: boolean;
    isAllMet: boolean;
  };

  // User Account Verification & Streaming Restrictions
  userVerificationRequests: UserVerificationRequest[];
  myUserVerification: UserVerificationRequest | null;
  myUserVerificationLoaded: boolean;
  userStreamRestrictions: UserStreamRestriction[];
  myActiveRestriction: UserStreamRestriction | null;
  isUserStreamCountable: boolean;
  usersDirectory: PublicUserSummary[];
  isUserVerificationPromptOpen: boolean;
  setUserVerificationPromptOpen: (isOpen: boolean) => void;
  isUserVerificationModalOpen: boolean;
  setUserVerificationModalOpen: (isOpen: boolean) => void;
  isRestrictionNoticeOpen: boolean;
  setRestrictionNoticeOpen: (isOpen: boolean) => void;
  getUserAccountCreatedAt: (user?: User | null) => string;
  getUserListeningHistory7Days: (userId: string) => Promise<UserListeningHistoryEntry[]>;
  submitUserVerificationRequest: (params: {
    telegramUsername: string;
    deviceCount: number;
    rulesAccepted: boolean;
    listeningHistory: UserListeningHistoryEntry[];
  }) => Promise<{ ok: boolean; error?: string }>;
  updateUserVerificationStatus: (
    id: string,
    status: UserVerificationStatus,
    rejectionReason?: string
  ) => Promise<boolean>;
  applyUserStreamRestriction: (params: {
    user: PublicUserSummary;
    durationLabel: string;
    restrictedUntil: string;
    reason: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  liftUserStreamRestriction: (restrictionId: string) => Promise<boolean>;
  refreshUserModerationData: () => Promise<void>;

  // Editorial Playlists & Submissions
  editorialPlaylists: EditorialPlaylist[];
  editorialSubmissions: EditorialPlaylistSubmission[];
  submitEditorialTrackRequest: (params: {
    playlistId: string;
    releaseId: string;
    releaseTitle: string;
    trackId: string;
    trackTitle: string;
    trackHueq?: string;
  }) => Promise<boolean>;
  markEditorialDecisionsSeen: (submissionIds: string[]) => Promise<void>;
  approveEditorialSubmission: (submissionId: string, replaceTrackId?: string) => Promise<{ ok: boolean; needsReplacement?: boolean }>;
  rejectEditorialSubmission: (submissionId: string, reason?: string) => Promise<boolean>;
  updateEditorialPlaylistTracks: (playlistId: string, trackIds: string[]) => Promise<boolean>;

  // HUEQ Helper
  getTrackByHueq: (hueq: string) => Track | undefined;

  // Modal States
  isCreatePlaylistOpen: boolean;
  setCreatePlaylistOpen: (isOpen: boolean) => void;
  playlistIdToEdit: string | null; 
  setPlaylistIdToEdit: (id: string | null) => void;
  
  isMobilePlayerOpen: boolean;
  setMobilePlayerOpen: (isOpen: boolean) => void;
  
  isFullScreenLyricsOpen: boolean;
  setFullScreenLyricsOpen: (isOpen: boolean) => void;
  toggleFullScreenLyrics: () => void;
  
  isQueueOpen: boolean;
  setQueueOpen: (isOpen: boolean) => void;
  toggleQueue: () => void;
  shuffleQueue: Track[];
  reshuffleQueue: () => void;
  getUpcomingTracks: () => Track[];
  removeFromQueue: (trackId: string) => void;
  clearQueue: () => void;
  
  isAddToPlaylistOpen: boolean;
  trackIdToAdd: string | null;
  openAddToPlaylist: (trackId: string) => void;
  closeAddToPlaylist: () => void;

  isDeleteModalOpen: boolean;
  playlistToDelete: string | null;
  openDeleteModal: (id: string) => void;
  closeDeleteModal: () => void;
  confirmDeletePlaylist: () => void;

  isProfileModalOpen: boolean;
  setProfileModalOpen: (isOpen: boolean) => void;

  // Share Modal
  shareModalData: ShareModalData | null;
  openShareModal: (data: Omit<ShareModalData, 'isOpen'>) => void;
  closeShareModal: () => void;

  // Popular tracks mode across artists
  popularMode: 'trending' | 'alltime';
  setPopularMode: (mode: 'trending' | 'alltime') => void;

  // Actions
  setView: (v: ViewState) => void;
  goToArtist: (artistName: string) => void;
  getArtistStats: (artistName: string) => ArtistStats;
  toggleFollowArtist: (artistName: string) => void;
  isArtistFollowed: (artistName: string) => boolean;
  toggleBlockArtist: (artistName: string) => void;
  isArtistBlocked: (artistName: string) => boolean;
  toggleBlockTrack: (trackId: string) => void;
  isTrackBlocked: (track: Track) => boolean;
  isTrackIdBlocked: (trackId: string) => boolean;
  goBack: () => void;
  playTrack: (track: Track, newQueue?: Track[], contextAlbumId?: string, contextPlaylistId?: string) => void;
  playNext: (track: Track) => void;
  currentQueue: Track[];
  togglePlay: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seek: (time: number) => void;
  getPlaybackSnapshot: () => { currentTime: number; duration: number; paused: boolean; playbackRate: number; readyState: number };
  setVolume: (vol: number) => void;
  toggleRepeat: () => void;
  toggleShuffle: () => void;
  
  createPlaylist: (name: string, description?: string, cover?: string, isPublic?: boolean) => void;
  editPlaylist: (id: string, name: string, description?: string, cover?: string, isPublic?: boolean) => void;
  deletePlaylist: (id: string) => void; 
  addToPlaylist: (playlistId: string, trackId: string) => void;
  removeFromPlaylist: (playlistId: string, trackId: string) => void;
  togglePlaylistSave: (playlistId: string) => void; 
  
  toggleLike: (trackId: string) => void;
  isLiked: (trackId: string) => boolean;
  toggleAlbumLike: (albumId: string) => void;
  isAlbumLiked: (albumId: string) => boolean;
  isSupabaseConnected: boolean;
  clearAppCache: (keepAuth?: boolean) => Promise<void>;
  getTrackStreamInfo: (trackId: string) => { streamedToday: number; dailyLimit: number; remaining: number };

  // Huevify Wrapped 2026 (Listener Edition)
  wrapped2026Summary: Wrapped2026Summary | null;
  isWrapped2026Loading: boolean;
  loadOrComputeWrapped2026: (forceRefresh?: boolean) => Promise<Wrapped2026Summary | null>;
  markWrapped2026Completed: () => Promise<void>;
  saveWrapped2026PlaylistAction: () => Promise<Playlist | null>;
  pauseMainPlayerForOverlay: () => void;
  openWrapped2026: () => void;
  exitWrapped2026: () => void;

  // New Year 2027 Gift
  firstTrack2027: FirstTrack2027Record | null;
  markFirstTrack2027Opened: () => void;
}

const StoreContext = createContext<StoreContextType | undefined>(undefined);

export const useStore = () => {
  const context = useContext(StoreContext);
  if (context === undefined) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
};

export const generateHUEQ = (): string => {
    const randomDigit = () => Math.floor(Math.random() * 10);
    const randomChar = () => String.fromCharCode(65 + Math.floor(Math.random() * 26)); // A-Z
    return `${randomDigit()}${randomDigit()}${randomDigit()}${randomChar()}${randomChar()}${randomDigit()}`;
};

export const getTrackIdFromHueq = (hueq: string): string =>
    `dist_trk_hueq_${encodeURIComponent(hueq.trim().toUpperCase())}`;

const LEGACY_TRACK_IDS_BY_HUEQ: Record<string, string[]> = {
    '782BK1': ['dist_trk_rel_1792097971231_0']
};

const hasConfirmedV2PlaysCache = (): boolean =>
    StorageService.load<number>(TRACK_PLAYS_SYNC_AT_KEY, 0) > 0 &&
    StorageService.load<string>(TRACK_PLAYS_CURSOR_KEY, '') !== '';

const hasPlayEntryForTrack = (track: Track, plays: Record<string, number>): boolean => {
    if (plays[track.id] !== undefined) return true;
    if ((track.legacyIds || []).some(id => plays[id] !== undefined)) return true;
    const hueqCode = (track.hueq || '').trim().toUpperCase();
    if (hueqCode) {
        if (plays[hueqCode] !== undefined) return true;
        const hueqCanonicalId = getTrackIdFromHueq(hueqCode);
        if (plays[hueqCanonicalId] !== undefined) return true;
    }
    return false;
};

const getPlaysForTrack = (track: Track, plays: Record<string, number>): number => {
    const hueqCode = (track.hueq || '').trim().toUpperCase();
    const hueqCanonicalId = hueqCode ? getTrackIdFromHueq(hueqCode) : '';
    return Math.max(
        track.plays || 0,
        plays[track.id] || 0,
        ...(track.legacyIds || []).map(id => plays[id] || 0),
        hueqCode ? (plays[hueqCode] || 0) : 0,
        hueqCanonicalId ? (plays[hueqCanonicalId] || 0) : 0
    );
};

const canonicalizeDailyPlays = (plays: Record<string, number>, availableTracks: Track[]): Record<string, number> => {
    const canonical = { ...plays };
    availableTracks.forEach(track => {
        const legacyPlays = (track.legacyIds || []).reduce((sum, id) => {
            const count = canonical[id] || 0;
            delete canonical[id];
            return sum + count;
        }, 0);
        if (legacyPlays > 0) {
            canonical[track.id] = (canonical[track.id] || 0) + legacyPlays;
        }
    });
    return canonical;
};

// Anti-stream-farming limit: max counted plays per track from a user/device within rolling 24 hours
export const DAILY_COUNTED_STREAMS_PER_TRACK = 20;

export const getOrCreateDeviceId = (): string => {
  let devId = StorageService.load<string>('huevify_device_id', '');
  if (!devId) {
    devId = 'dev_' + Math.random().toString(36).substring(2, 11) + '_' + Date.now().toString(36);
    StorageService.save('huevify_device_id', devId);
  }
  return devId;
};

const computeRankChangesFromSupabaseLogs = async (
  currentChart: DailyChartTrack[],
  publicationPoint: Date,
  availableTracks: Track[],
  options?: {
    cycleDurationMs?: number;
    cachePrefix?: string;
    ranksComputedAtKey?: string;
    prevChartKey?: string;
    isWeekly?: boolean;
  }
): Promise<DailyChartTrack[]> => {
  if (!currentChart || currentChart.length === 0) return [];

  const cycleDurationMs = options?.cycleDurationMs ?? 24 * 60 * 60 * 1000;
  const cachePrefix = options?.cachePrefix ?? 'huevify_prev_top25_cache_v1';
  const ranksComputedAtKey = options?.ranksComputedAtKey ?? 'huevify_chart_ranks_computed_at';
  const prevChartKey = options?.prevChartKey ?? 'huevify_previous_daily_chart';
  const isWeekly = Boolean(options?.isWeekly);

  const cycleStart = new Date(publicationPoint.getTime() - cycleDurationMs);
  const prevCycleStart = new Date(cycleStart.getTime() - cycleDurationMs);
  const prevCycleEnd = cycleStart;
  const prevCycleKey = prevCycleStart.toISOString();

  const cachedPrevTop = StorageService.load<{ cycleKey: string; top25Ids: string[] } | null>(cachePrefix, null);
  let prevTop25Ids: string[] = [];

  if (cachedPrevTop && cachedPrevTop.cycleKey === prevCycleKey && Array.isArray(cachedPrevTop.top25Ids)) {
    prevTop25Ids = cachedPrevTop.top25Ids;
  } else {
    let prevPeriodPlaysMap: Record<string, number> = {};

    if (isSupabaseConfigured()) {
      try {
        const rangePlays = isWeekly
          ? await SupabaseService.fetchWeeklyPlaysRange(prevCycleStart.toISOString(), prevCycleEnd.toISOString())
          : await SupabaseService.fetchDailyPlaysRange(prevCycleStart.toISOString(), prevCycleEnd.toISOString());
        if (rangePlays) {
          prevPeriodPlaysMap = rangePlays;
        }
      } catch (e) {
        console.warn('Error fetching previous cycle plays from Supabase:', e);
      }
    }

    // Fallback to local logs if Supabase was empty / not configured
    if (Object.keys(prevPeriodPlaysMap).length === 0) {
      const localLogs = StorageService.load<Array<{ trackId: string; plays: number; timestamp: number }>>('huevify_play_logs', []);
      const periodLogs = localLogs.filter(l => l.timestamp >= prevCycleStart.getTime() && l.timestamp < prevCycleEnd.getTime());
      const bucketLogs: Record<string, number[]> = {};
      periodLogs.forEach(l => {
        const dayKey = isWeekly
          ? Math.floor((l.timestamp - 18 * 60 * 60 * 1000) / (24 * 60 * 60 * 1000))
          : 0;
        const key = `${l.trackId}::${dayKey}`;
        if (!bucketLogs[key]) bucketLogs[key] = [];
        bucketLogs[key].push(l.plays || 1);
      });
      Object.entries(bucketLogs).forEach(([key, playsList]) => {
        const tid = key.split('::')[0];
        const validPlays = playsList.slice(0, 20);
        prevPeriodPlaysMap[tid] = (prevPeriodPlaysMap[tid] || 0) + validPlays.reduce((sum, p) => sum + p, 0);
      });
    }

    const currentIdByPreviousId = new Map<string, string>();
    availableTracks.forEach(track => {
      currentIdByPreviousId.set(track.id, track.id);
      (track.legacyIds || []).forEach(id => currentIdByPreviousId.set(id, track.id));
    });
    const canonicalPreviousPlays: Record<string, number> = {};
    Object.entries(prevPeriodPlaysMap).forEach(([id, plays]) => {
      const currentId = currentIdByPreviousId.get(id) || id;
      canonicalPreviousPlays[currentId] = (canonicalPreviousPlays[currentId] || 0) + plays;
    });

    const savedPreviousChart = StorageService.load<DailyChartTrack[]>(prevChartKey, []);

    // Build the previous cycle Top 25
    const liveTracks = availableTracks.filter(t => !isTestTrack(t));

    if (Object.keys(canonicalPreviousPlays).length > 0) {
      const prevSorted = liveTracks
        .map(t => ({
          id: t.id,
          dailyPlays: canonicalPreviousPlays[t.id] || 0,
          plays: t.plays || 0,
          title: t.title
        }))
        .filter(t => t.dailyPlays > 0)
        .sort((a, b) => {
          if (b.dailyPlays !== a.dailyPlays) return b.dailyPlays - a.dailyPlays;
          if (b.plays !== a.plays) return b.plays - a.plays;
          return a.title.localeCompare(b.title);
        })
        .slice(0, 25);

      prevTop25Ids = prevSorted.map(t => t.id);
    } else if (savedPreviousChart.length > 0) {
      prevTop25Ids = Array.from(new Set(savedPreviousChart.map(t =>
        currentIdByPreviousId.get(t.id) || t.id
      )));
    }

    if (prevTop25Ids.length > 0 && availableTracks.length > 0) {
      StorageService.save(cachePrefix, {
        cycleKey: prevCycleKey,
        top25Ids: prevTop25Ids
      });
    }
  }

  StorageService.save(ranksComputedAtKey, publicationPoint.toISOString());

  return currentChart.map((track, idx) => {
    const currentRank = idx + 1;
    const prevIndex = prevTop25Ids.indexOf(track.id);

    if (prevIndex !== -1) {
      const previousRank = prevIndex + 1;
      let rankChange: ChartRankChange = 'SAME';
      if (previousRank > currentRank) {
        rankChange = 'UP';
      } else if (previousRank < currentRank) {
        rankChange = 'DOWN';
      } else {
        rankChange = 'SAME';
      }
      return {
        ...track,
        previousRank,
        rankChange
      };
    } else {
      return {
        ...track,
        previousRank: undefined,
        rankChange: 'NEW' as ChartRankChange
      };
    }
  });
};

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // --- Auth State ---
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    const saved = StorageService.load<User | null>('huevify_current_user', null);
    const users = StorageService.load<User[]>('huevify_users', []);
    if (users.some(user => user.password)) {
      StorageService.save('huevify_users', users.map(user => ({ ...user, password: '' })));
    }
    // Clean up any previously auto-created telegram guest or telegram accounts
    if (saved && (saved.id?.startsWith('tg_') || saved.username === 'telegram_user')) {
      StorageService.save('huevify_current_user', null);
      return null;
    }
    if (saved) {
      const safeUser = { ...saved, password: '' };
      if (saved.password) StorageService.save('huevify_current_user', safeUser);
      return safeUser;
    }
    return null;
  });
  const [isInitialized, setIsInitialized] = useState(false);

  // --- Settings State ---
  const [appSettings, setAppSettingsState] = useState<AppSettings>({
    accentColor: '#1ed760',
    language: 'English',
    allowExplicitContent: true, // Default to true
    autoPlay: true,
    crossfade: 0,
    crossfadeEnabled: false,
    albumCoverIndexes: {},
    liquidGlassNav: true,
    newYearThemeEnabled: true,
    accentFromCover: false
  });
  const [dynamicAccentColor, setDynamicAccentColor] = useState<string | null>(null);

  const t = (key: string, defaultText?: string): string => {
      const lang = appSettings.language;
      const dict = TRANSLATIONS[lang] || TRANSLATIONS.English;
      const val = dict[key];
      // Explicitly check for undefined because empty string is a valid translation
      if (val !== undefined) return val;
      return defaultText || key;
  };

  // Helper ID
  const likedPlaylistId = currentUser ? `liked_${currentUser.id}` : 'liked';

  const ensureUserLikedPlaylist = (list: Playlist[], user: User | null = currentUser): Playlist[] => {
      const likedId = user ? `liked_${user.id}` : 'liked';
      const existing = list.find(p => p.id === likedId || (user && p.id.startsWith('liked') && p.ownerId === user.id));
      if (existing) {
          // Ensure correct ID and ownerId
          if (existing.id !== likedId || (user && existing.ownerId !== user.id)) {
              return list.map(p => (p === existing ? { ...p, id: likedId, ownerId: user?.id } : p));
          }
          return list;
      }

      const localPlaylists = StorageService.load<Playlist[]>('huevify_playlists', []);
      const existingLocal = localPlaylists.find(p => p.id === likedId || (user && p.id.startsWith('liked') && p.ownerId === user.id) || (p.id === 'liked' && (!user || p.ownerId === user.id)));

      const likedPl: Playlist = existingLocal ? { ...existingLocal, id: likedId, ownerId: user?.id } : {
          id: likedId,
          name: 'Liked Songs',
          tracks: [],
          isSystem: true,
          description: 'Your favorite tracks',
          ownerId: user?.id
      };

      return [likedPl, ...list];
  };

  // --- Data State ---
  const [tracks, setTracks] = useState<Track[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>(() => {
    const user = StorageService.load<User | null>('huevify_current_user', null);
    const localPlaylists = StorageService.load<Playlist[]>('huevify_playlists', []);
    return ensureUserLikedPlaylist(localPlaylists, user);
  });
  const playlistsRef = useRef(playlists);
  playlistsRef.current = playlists;
  const setPlaylistsIfChanged = (nextPlaylists: Playlist[]) => {
    setPlaylists(previous => samePlaylistList(previous, nextPlaylists) ? previous : nextPlaylists);
  };
  const [recommendations, setRecommendations] = useState<Track[]>([]);
  const [dailyMix, setDailyMix] = useState<Track[]>([]);
  const [dailyDateKey, setDailyDateKey] = useState<string>(() => getLocalDateKey());
  const [cloudCatalogSyncedUserId, setCloudCatalogSyncedUserId] = useState<string | null>(null);
  const [userPrefsSyncedUserId, setUserPrefsSyncedUserId] = useState<string | null>(null);
  const [remoteDailyMixUserId, setRemoteDailyMixUserId] = useState<string | null>(null);
  const [remoteDailyMixByDate, setRemoteDailyMixByDate] = useState<Record<string, { trackIds: string[]; version?: number; updatedAt?: number }>>({});
  const [listeningHistory, setListeningHistory] = useState<Array<{ trackId: string; timestamp: number }>>([]);
  const [listeningHistoryUserId, setListeningHistoryUserId] = useState<string | null>(null);
  const [listeningHistorySyncedUserId, setListeningHistorySyncedUserId] = useState<string | null>(null);
  const prefsLoadSucceededRef = useRef<Record<string, boolean>>({});
  const historyLoadSucceededRef = useRef<Record<string, boolean>>({});
  const uploadedDailyMixKeyRef = useRef<string | null>(null);
  const [recentlyPlayed, setRecentlyPlayed] = useState<Track[]>([]);
  const [recentContexts, setRecentContexts] = useState<RecentContextItem[]>(() => {
    const user = StorageService.load<User | null>('huevify_current_user', null);
    return user ? StorageService.load<RecentContextItem[]>(`huevify_recent_contexts_${user.id}`, []) : [];
  });
  const [likedAlbumIds, setLikedAlbumIds] = useState<string[]>(() => {
    const user = StorageService.load<User | null>('huevify_current_user', null);
    return user ? StorageService.load<string[]>(`huevify_liked_albums_${user.id}`, []) : [];
  });
  const [followedArtists, setFollowedArtists] = useState<string[]>(() => {
    const user = StorageService.load<User | null>('huevify_current_user', null);
    return user ? StorageService.load<string[]>(`huevify_followed_artists_${user.id}`, []) : [];
  });
  const [blockedArtists, setBlockedArtists] = useState<string[]>(() => {
    const user = StorageService.load<User | null>('huevify_current_user', null);
    return user ? StorageService.load<string[]>(`huevify_blocked_artists_${user.id}`, []) : [];
  });
  const [blockedTrackIds, setBlockedTrackIds] = useState<string[]>(() => {
    const user = StorageService.load<User | null>('huevify_current_user', null);
    return user ? StorageService.load<string[]>(`huevify_blocked_tracks_${user.id}`, []) : [];
  });
  
  const [dailyChart, setDailyChart] = useState<DailyChartTrack[]>(() => {
    return StorageService.load<DailyChartTrack[]>('huevify_daily_chart', []);
  });
  const [weeklyChart, setWeeklyChart] = useState<WeeklyChartTrack[]>(() => {
    return StorageService.load<WeeklyChartTrack[]>('huevify_weekly_chart', []);
  });
  const [monthlyTrackPlays, setMonthlyTrackPlays] = useState<Record<string, number>>(() => {
    const cached = StorageService.load<CachedMonthlyTrackPlays | null>(MONTHLY_PLAY_CACHE_KEY, null);
    return cached?.plays || getLocalMonthlyTrackPlays();
  });
  const [trackPlaysStatus, setTrackPlaysStatus] = useState<StatsLoadStatus>(() => {
    if (!isSupabaseConfigured()) return 'ready';
    return hasConfirmedV2PlaysCache() ? 'ready' : 'loading';
  });
  const [monthlyPlaysStatus, setMonthlyPlaysStatus] = useState<StatsLoadStatus>(() => {
    if (!isSupabaseConfigured()) return 'ready';
    const cached = StorageService.load<CachedMonthlyTrackPlays | null>(MONTHLY_PLAY_CACHE_KEY, null);
    return cached && cached.cachedAt > 0 ? 'ready' : 'loading';
  });
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isSupabaseConnected, setIsSupabaseConnected] = useState<boolean>(isSupabaseConfigured());
  
  // --- Artist Hub State ---
  const [isArtistHubOpen, setArtistHubOpen] = useState(false);
  const [currentArtist, setCurrentArtist] = useState<ArtistAccount | null>(null);
  const [currentModerator, setCurrentModerator] = useState<ModeratorAccount | null>(null);
  const [artistAccounts, setArtistAccounts] = useState<ArtistAccount[]>([]);
  const artistAccountsRef = useRef<ArtistAccount[]>([]);

  const syncCurrentArtistFromAccounts = useCallback((accounts: ArtistAccount[]) => {
    if (!accounts || accounts.length === 0) return;
    setCurrentArtist(prev => {
      if (!prev) return null;
      const prevUsername = (prev.username || '').trim().toLowerCase();
      const match =
        accounts.find(a => a.id === prev.id) ||
        (prevUsername ? accounts.find(a => (a.username || '').trim().toLowerCase() === prevUsername) : undefined);
      if (!match) return prev;
      const changed =
        Boolean(prev.isVerified) !== Boolean(match.isVerified) ||
        prev.status !== match.status ||
        (prev.verifiedAt || undefined) !== (match.verifiedAt || undefined) ||
        (prev.verificationRequestId || undefined) !== (match.verificationRequestId || undefined) ||
        prev.artistName !== match.artistName ||
        (prev.avatar || undefined) !== (match.avatar || undefined) ||
        (prev.bio || undefined) !== (match.bio || undefined) ||
        JSON.stringify(prev.artistPick || null) !== JSON.stringify(match.artistPick || null);
      if (!changed) return prev;
      const nextSession: ArtistAccount = { ...match, password: '' };
      StorageService.save('huevify_current_artist', nextSession);
      return nextSession;
    });
  }, []);

  useEffect(() => {
    artistAccountsRef.current = artistAccounts;
    syncCurrentArtistFromAccounts(artistAccounts);
  }, [artistAccounts, syncCurrentArtistFromAccounts]);
  const [releaseRequests, setReleaseRequests] = useState<ReleaseRequest[]>([]);
  const releaseRequestsRef = useRef<ReleaseRequest[]>([]);
  releaseRequestsRef.current = releaseRequests;
  const [profileEditRequests, setProfileEditRequests] = useState<ProfileEditRequest[]>([]);
  const [verificationRequests, setVerificationRequests] = useState<ArtistVerificationRequest[]>(() =>
    StorageService.load<ArtistVerificationRequest[]>('huevify_verification_requests', [])
  );
  const [editorialPlaylists, setEditorialPlaylists] = useState<EditorialPlaylist[]>(() =>
    normalizeEditorialPlaylists(StorageService.load<EditorialPlaylist[]>('huevify_editorial_playlists', DEFAULT_EDITORIAL_PLAYLISTS))
  );
  const [editorialSubmissions, setEditorialSubmissions] = useState<EditorialPlaylistSubmission[]>(() =>
    StorageService.load<EditorialPlaylistSubmission[]>('huevify_editorial_submissions', [])
  );
  // --- User Account Verification & Streaming Restrictions State ---
  const [userVerificationRequests, setUserVerificationRequests] = useState<UserVerificationRequest[]>(() =>
    StorageService.load<UserVerificationRequest[]>('huevify_user_verifications', [])
  );
  const [myUserVerification, setMyUserVerification] = useState<UserVerificationRequest | null>(null);
  const [myUserVerificationLoaded, setMyUserVerificationLoaded] = useState(false);
  const [userStreamRestrictions, setUserStreamRestrictions] = useState<UserStreamRestriction[]>(() =>
    StorageService.load<UserStreamRestriction[]>('huevify_user_restrictions', [])
  );
  const [myActiveRestriction, setMyActiveRestriction] = useState<UserStreamRestriction | null>(null);
  const [usersDirectory, setUsersDirectory] = useState<PublicUserSummary[]>(() =>
    StorageService.load<PublicUserSummary[]>('huevify_users_directory', [])
  );
  const [isUserVerificationPromptOpen, setUserVerificationPromptOpen] = useState(false);
  const [isUserVerificationModalOpen, setUserVerificationModalOpen] = useState(false);
  const [isRestrictionNoticeOpen, setRestrictionNoticeOpen] = useState(false);
  const [myAccountCreatedAtRemote, setMyAccountCreatedAtRemote] = useState<string | null>(null);
  const verificationPromptShownForRef = useRef<string | null>(null);
  const restrictionNoticeShownIdsRef = useRef<Set<string>>(new Set());
  const myUserVerificationRef = useRef<UserVerificationRequest | null>(null);
  myUserVerificationRef.current = myUserVerification;
  const myActiveRestrictionRef = useRef<UserStreamRestriction | null>(null);
  myActiveRestrictionRef.current = myActiveRestriction;
  const [hasModerator, setHasModerator] = useState(false);
  const [existingArtists, setExistingArtists] = useState<string[]>([]);
  // Legacy deletions
  const [deletedLegacyIds, setDeletedLegacyIds] = useState<string[]>([]);

  // --- Player State ---
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [activePlaybackAlbumId, setActivePlaybackAlbumId] = useState<string | null>(null);
  const [currentQueue, setCurrentQueue] = useState<Track[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playMode, setPlayMode] = useState<PlayMode>(PlayMode.OFF);
  const [isShuffle, setIsShuffle] = useState(false);
  const [volume, setVolumeState] = useState(() => StorageService.load<number>('huevify_volume', 1));
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hasCountedListen, setHasCountedListen] = useState(false);

  // --- UI State ---
  if (typeof window !== 'undefined' && window.location.hash === '#/wrapped/2026') {
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch {
      window.location.hash = '';
    }
  }
  const [view, setViewInternal] = useState<ViewState>({ type: 'HOME' });
  const [history, setHistory] = useState<ViewState[]>([]);
  const [wrapped2026Summary, setWrapped2026Summary] = useState<Wrapped2026Summary | null>(() => {
    const user = StorageService.load<User | null>('huevify_current_user', null);
    return user ? StorageService.load<Wrapped2026Summary | null>(`huevify_wrapped_2026_${user.id}`, null) : null;
  });
  const [isWrapped2026Loading, setIsWrapped2026Loading] = useState(false);
  const wrappedComputePromiseRef = useRef<Promise<Wrapped2026Summary | null> | null>(null);
  const wrappedAutoOpenCheckedUserRef = useRef<string | null>(null);
  const [firstTrack2027, setFirstTrack2027] = useState<FirstTrack2027Record | null>(() => {
    const user = StorageService.load<User | null>('huevify_current_user', null);
    const key = `huevify_first_track_2027_${user?.id || 'guest'}`;
    return StorageService.load<FirstTrack2027Record | null>(key, null);
  });

  useEffect(() => {
    const key = `huevify_first_track_2027_${currentUser?.id || 'guest'}`;
    setFirstTrack2027(StorageService.load<FirstTrack2027Record | null>(key, null));
  }, [currentUser?.id]);

  const markFirstTrack2027Opened = useCallback(() => {
    setFirstTrack2027(prev => {
      if (!prev || prev.opened) return prev;
      const updated: FirstTrack2027Record = { ...prev, opened: true };
      const key = `huevify_first_track_2027_${currentUser?.id || 'guest'}`;
      StorageService.save(key, updated);
      return updated;
    });
  }, [currentUser?.id]);
  
  // Modals
  const [isCreatePlaylistOpen, setCreatePlaylistOpen] = useState(false);
  const [playlistIdToEdit, setPlaylistIdToEdit] = useState<string | null>(null);
  const [isMobilePlayerOpen, setMobilePlayerOpen] = useState(false);
  const [isFullScreenLyricsOpen, setFullScreenLyricsOpen] = useState(false);
  const toggleFullScreenLyrics = () => setFullScreenLyricsOpen(prev => !prev);
  const [isQueueOpen, setQueueOpen] = useState(false);
  const toggleQueue = () => setQueueOpen(prev => !prev);
  const [shuffleQueue, setShuffleQueue] = useState<Track[]>([]);
  const [isAddToPlaylistOpen, setAddToPlaylistOpen] = useState(false);
  const [trackIdToAdd, setTrackIdToAdd] = useState<string | null>(null);
  const [isProfileModalOpen, setProfileModalOpen] = useState(false);
  
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [playlistToDelete, setPlaylistToDelete] = useState<string | null>(null);

  // --- Share Modal State ---
  const [shareModalData, setShareModalData] = useState<ShareModalData | null>(null);
  const openShareModal = (data: Omit<ShareModalData, 'isOpen'>) => {
    setShareModalData({ ...data, isOpen: true });
  };
  const closeShareModal = () => {
    setShareModalData(null);
  };

  // --- Popular Mode State (trending / alltime) ---
  const [popularMode, setPopularModeState] = useState<'trending' | 'alltime'>(() => {
    try {
      const saved = StorageService.load<string>('huevify_popular_mode', 'trending');
      return saved === 'alltime' ? 'alltime' : 'trending';
    } catch {
      return 'trending';
    }
  });

  const setPopularMode = (mode: 'trending' | 'alltime') => {
    setPopularModeState(mode);
    StorageService.save('huevify_popular_mode', mode);
  };

  // --- Telegram Mini App Deep Linking ---
  const [pendingDeepLink, setPendingDeepLink] = useState<{ type: 'ALBUM' | 'ARTIST'; id: string } | null>(() => {
    const raw = getTelegramStartParam();
    return raw ? decodeTelegramStartParam(raw) : null;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const tg = (window as any).Telegram?.WebApp;
    if (tg) {
      try {
        tg.ready?.();
        tg.expand?.();
      } catch (e) {
        console.warn('Telegram WebApp ready error:', e);
      }
    }

    // Clean up any stale auto-created telegram accounts from users list if any
    try {
      const users = StorageService.load<User[]>('huevify_users', []);
      const filtered = users.filter(u => !u.id?.startsWith('tg_') && u.username !== 'telegram_user');
      if (filtered.length !== users.length) {
        StorageService.save('huevify_users', filtered);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!pendingDeepLink || !currentUser) return;
    if (albums.length === 0) return;

    if (pendingDeepLink.type === 'ALBUM') {
      const targetId = String(pendingDeepLink.id || '').trim().toLowerCase();
      const match = albums.find(a => {
        if (!a) return false;
        const aId = String(a.id || '').trim().toLowerCase();
        const aTitle = String(a.title || '').trim().toLowerCase();
        return (aId && aId === targetId) || (aTitle && aTitle === targetId);
      });
      if (match) {
        setViewInternal({ type: 'ALBUM', id: match.id });
        setPendingDeepLink(null);
      } else {
        setViewInternal({ type: 'ALBUM', id: pendingDeepLink.id });
        setPendingDeepLink(null);
      }
    } else if (pendingDeepLink.type === 'ARTIST') {
      goToArtist(pendingDeepLink.id);
      setPendingDeepLink(null);
    }
  }, [pendingDeepLink, albums, currentUser]);

  // --- Refs ---
  const [audioElements] = useState(() => {
    const createStreamingAudio = () => {
      const audio = new Audio();
      audio.preload = 'none';
      return audio;
    };

    return {
      audioA: createStreamingAudio(),
      audioB: createStreamingAudio()
    };
  });
  const audioRefA = useRef<HTMLAudioElement>(audioElements.audioA);
  const audioRefB = useRef<HTMLAudioElement>(audioElements.audioB);
  const activeChannelRef = useRef<'A' | 'B'>('A');
  const crossfadeIntervalRef = useRef<number | null>(null);
  const crossfadeTriggeredRef = useRef(false);
  const pendingTrackLoadTimerRef = useRef<number | null>(null);
  const lastNetworkAudioLoadAtRef = useRef(0);
  const audioRetryCountRef = useRef<{ A: number; B: number }>({ A: 0, B: 0 });
  const audioRetryTimerRef = useRef<{ A: number | null; B: number | null }>({ A: null, B: null });
  const cumulativeTimeRef = useRef(0);
  const lastTimeRef = useRef(0);
  const tracksRef = useRef<Track[]>(tracks);
  tracksRef.current = tracks;
  const currentTrackRef = useRef<Track | null>(currentTrack);
  currentTrackRef.current = currentTrack;
  const hasCountedListenRef = useRef(hasCountedListen);
  hasCountedListenRef.current = hasCountedListen;
  const playModeRef = useRef(playMode);
  playModeRef.current = playMode;
  const appSettingsRef = useRef(appSettings);
  appSettingsRef.current = appSettings;
  const handleListenCountRef = useRef<(track: Track) => void>(() => {});
  const nextTrackRef = useRef<() => void>(() => {});

  useEffect(() => {
    const migratedPlaylists = migrateLegacyPlaylistTracks(playlists, tracks);
    if (samePlaylistList(playlists, migratedPlaylists)) return;

    setPlaylists(migratedPlaylists);
    StorageService.save('huevify_playlists', migratedPlaylists);

    const likedId = currentUser ? `liked_${currentUser.id}` : 'liked';
    const likedPlaylist = migratedPlaylists.find(playlist => playlist.id === likedId);
    const changedPlaylists = migratedPlaylists.filter((playlist, index) => playlist !== playlists[index]);
    if (currentUser && likedPlaylist && changedPlaylists.some(playlist => playlist.id === likedId)) {
      StorageService.save(`huevify_liked_${currentUser.id}`, likedPlaylist.tracks);
      if (isSupabaseConfigured()) {
        SupabaseService.savePlaylist(likedPlaylist).catch(e => console.warn('Supabase migrated liked playlist sync error:', e));
        SupabaseService.saveUserPreferences(currentUser.id, { likedTracks: likedPlaylist.tracks })
          .catch(e => console.warn('Supabase migrated liked tracks sync error:', e));
      }
    }

    if (currentUser && isSupabaseConfigured()) {
      changedPlaylists
        .filter(playlist => playlist.id !== likedId && playlist.ownerId === currentUser.id)
        .forEach(playlist => {
          SupabaseService.savePlaylist(playlist).catch(e => console.warn('Supabase migrated playlist sync error:', e));
        });
    }
  }, [tracks, playlists, currentUser]);

  // Real-time Sync Channel
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);

  const getActiveAudio = () => activeChannelRef.current === 'A' ? audioRefA.current : audioRefB.current;
  const getInactiveAudio = () => activeChannelRef.current === 'A' ? audioRefB.current : audioRefA.current;
  const clearAudioRetry = (channel?: 'A' | 'B') => {
    const channels: ('A' | 'B')[] = channel ? [channel] : ['A', 'B'];
    channels.forEach(ch => {
      if (audioRetryTimerRef.current[ch] !== null) {
        clearTimeout(audioRetryTimerRef.current[ch]!);
        audioRetryTimerRef.current[ch] = null;
      }
      audioRetryCountRef.current[ch] = 0;
    });
  };

  const showNotification = (message: string, type: 'error' | 'success' | 'info' = 'info') => {
      const id = Date.now().toString();
      setNotifications(prev => [...prev, { id, message, type }]);
      setTimeout(() => dismissNotification(id), 5000);
  };

  const dismissNotification = (id: string) => {
      setNotifications(prev => prev.filter(n => n.id !== id));
  };

  const moderationReloadInFlight = useRef(false);
  const playlistReloadInFlight = useRef(false);
  const playlistReloadQueued = useRef(false);

  const reloadPlaylistsFromSupabase = async () => {
    if (playlistReloadInFlight.current) {
      playlistReloadQueued.current = true;
      return;
    }

    playlistReloadInFlight.current = true;
    try {
      do {
        playlistReloadQueued.current = false;
        const freshPlaylists = await SupabaseService.fetchPlaylists(currentUser?.id);
        if (freshPlaylists) {
          const normalizedPlaylists = migrateLegacyPlaylistTracks(freshPlaylists, tracksRef.current);
          const previousById = new Map(playlistsRef.current.map(playlist => [playlist.id, playlist]));
          const reconciledPlaylists = normalizedPlaylists.map(playlist => {
            const previous = previousById.get(playlist.id);
            if (!previous?.tracks.length || playlist.tracks.length > 0) return playlist;

            return {
              ...playlist,
              tracks: previous.tracks,
              customCover: playlist.customCover || previous.customCover
            };
          });
          const nextPlaylists = ensureUserLikedPlaylist(reconciledPlaylists.sort(comparePlaylistsById));
          setPlaylistsIfChanged(nextPlaylists);
          if (!samePlaylistList(StorageService.load<Playlist[]>('huevify_playlists', []), nextPlaylists)) {
            StorageService.save('huevify_playlists', nextPlaylists);
          }
        }
      } while (playlistReloadQueued.current);
    } finally {
      playlistReloadInFlight.current = false;
    }
  };

  // --- Reload Artist & Moderation Data in Realtime ---
  const reloadArtistAndModerationData = async () => {
    if (moderationReloadInFlight.current) return;
    moderationReloadInFlight.current = true;
    try {
      const storedArtists = StorageService.load<ArtistAccount[]>('huevify_artist_accounts', []);
      const storedRequests = StorageService.load<ReleaseRequest[]>('huevify_release_requests', []);
      const storedProfiles = StorageService.load<ProfileEditRequest[]>('huevify_profile_requests', []);
      const storedLegacy = StorageService.load<string[]>('huevify_deleted_legacy', []);
      const storedPlays = StorageService.load<Record<string, number>>('huevify_plays', {});
      const releaseCursor = StorageService.load<number>('huevify_release_catalog_cursor', 0);
      const artistCursor = StorageService.load<number>('huevify_artist_catalog_cursor', 0);

      if (isSupabaseConfigured()) {
        try {
          const isModActive = Boolean(currentModerator || StorageService.load<ModeratorAccount | null>('huevify_current_moderator', null));
          const activeArtistObj = currentArtist || StorageService.load<ArtistAccount | null>('huevify_current_artist', null);
          const [remoteCatalog, remoteArtistCatalog, remoteProfiles, remoteVerifications, remoteEditorialPls, remoteEditorialSubs] = await Promise.all([
            SupabaseService.syncReleaseCatalog(storedRequests, releaseCursor, true).catch(() => null),
            SupabaseService.syncArtistCatalog(storedArtists, artistCursor, true).catch(() => null),
            SupabaseService.fetchProfileEditRequests().catch(() => null),
            SupabaseService.fetchArtistVerificationRequests().catch(() => null),
            SupabaseService.fetchEditorialPlaylists().catch(() => null),
            SupabaseService.fetchEditorialPlaylistSubmissions(isModActive ? undefined : activeArtistObj?.id).catch(() => null)
          ]);

          if (remoteCatalog) {
            const cleanReleases = remoteCatalog.releases.filter(r => !isTestAlbum(r));
            setReleaseRequests(cleanReleases);
            StorageService.save('huevify_release_requests', cleanReleases);
            StorageService.save('huevify_release_catalog_cursor', remoteCatalog.cursor);
          } else {
            setReleaseRequests(storedRequests);
          }

          if (remoteArtistCatalog) {
            const cleanArtists = remoteArtistCatalog.artists.filter(a => !isTestArtist(a));
            setArtistAccounts(cleanArtists);
            StorageService.save('huevify_artist_accounts', cleanArtists);
            StorageService.save('huevify_artist_catalog_cursor', remoteArtistCatalog.cursor);
            syncCurrentArtistFromAccounts(cleanArtists);
          } else {
            setArtistAccounts(storedArtists);
          }

          if (remoteProfiles) {
            setProfileEditRequests(remoteProfiles);
            StorageService.save('huevify_profile_requests', remoteProfiles);
            StorageService.save('huevify_sync_profile_requests_at', Date.now());
          } else {
            setProfileEditRequests(storedProfiles);
          }

          if (remoteVerifications) {
            setVerificationRequests(remoteVerifications);
            StorageService.save('huevify_verification_requests', remoteVerifications);
            StorageService.save('huevify_sync_verifications_at', Date.now());
          } else {
            setVerificationRequests(StorageService.load<ArtistVerificationRequest[]>('huevify_verification_requests', []));
          }

          if (remoteEditorialPls) {
            setEditorialPlaylists(remoteEditorialPls);
            StorageService.save('huevify_editorial_playlists', remoteEditorialPls);
            StorageService.save('huevify_sync_editorial_playlists_at', Date.now());
          }

          if (remoteEditorialSubs) {
            setEditorialSubmissions(remoteEditorialSubs);
            StorageService.save('huevify_editorial_submissions', remoteEditorialSubs);
            StorageService.save('huevify_sync_editorial_subs_at', Date.now());
          }
        } catch (e) {
          setArtistAccounts(storedArtists);
          setReleaseRequests(storedRequests);
          setProfileEditRequests(storedProfiles);
          setVerificationRequests(StorageService.load<ArtistVerificationRequest[]>('huevify_verification_requests', []));
        }
      } else {
        setArtistAccounts(storedArtists);
        setReleaseRequests(storedRequests);
        setProfileEditRequests(storedProfiles);
        setVerificationRequests(StorageService.load<ArtistVerificationRequest[]>('huevify_verification_requests', []));
      }

      setDeletedLegacyIds(storedLegacy);
      const reqsToRefresh = StorageService.load<ReleaseRequest[]>('huevify_release_requests', []);
      refreshLibrary(reqsToRefresh, storedPlays);
    } catch (err) {
      console.error("reloadArtistAndModerationData error:", err);
    } finally {
      moderationReloadInFlight.current = false;
    }
  };

  // --- Realtime Syncing across tabs, windows, and custom events ---
  useEffect(() => {
      const handleSyncMessage = (type: string, payload?: unknown) => {
          if (type === 'PLAYLISTS_UPDATE') {
              const nextPlaylists = Array.isArray(payload)
                  ? payload as Playlist[]
                  : (() => {
                      try {
                          const stored = window.localStorage.getItem('huevify_playlists');
                          return stored ? JSON.parse(stored) as Playlist[] : StorageService.load<Playlist[]>('huevify_playlists', []);
                      } catch (error) {
                          console.warn('Failed to read playlists from another tab:', error);
                          return StorageService.load<Playlist[]>('huevify_playlists', []);
                      }
                  })();
                  setPlaylistsIfChanged(migrateLegacyPlaylistTracks(nextPlaylists, tracksRef.current));
          }
          if (type === 'TRACKS_UPDATE') {
              const requests = StorageService.load<ReleaseRequest[]>('huevify_release_requests', []);
              const storedPlays = StorageService.load<Record<string, number>>('huevify_plays', {});
              refreshLibrary(requests, storedPlays);
          }
          if (type === 'ARTIST_DATA_UPDATE') {
              reloadArtistAndModerationData();
          }
          if (type === 'SETTINGS_UPDATE' && currentUser) {
              const userSettings = StorageService.load<AppSettings | null>(`huevify_settings_${currentUser.id}`, null);
              if (userSettings) setAppSettingsState(prev => ({ ...prev, ...userSettings }));
          }
      };

      try {
          if (typeof BroadcastChannel !== 'undefined') {
              broadcastChannelRef.current = new BroadcastChannel('huevify_sync');
              
              broadcastChannelRef.current.onmessage = (event) => {
                  try {
                      if (event.data?.type) handleSyncMessage(event.data.type, event.data.payload);
                  } catch (err) {
                      console.error("Sync error:", err);
                  }
              };
          }
      } catch (e) {
          console.warn("BroadcastChannel not supported in this browser.", e);
      }

      const handleCustomSync = (e: any) => {
          if (e.detail?.type) handleSyncMessage(e.detail.type, e.detail.payload);
      };

      const handleStorageEvent = (e: StorageEvent) => {
          if (
              e.key === 'huevify_release_requests' ||
              e.key === 'huevify_artist_accounts' ||
              e.key === 'huevify_profile_requests' ||
              e.key === 'huevify_verification_requests' ||
              e.key === 'huevify_deleted_legacy'
          ) {
              reloadArtistAndModerationData();
          }
          if (e.key === 'huevify_playlists') {
              if (e.newValue) {
                  try {
                      const updatedPlaylists = JSON.parse(e.newValue);
                      if (Array.isArray(updatedPlaylists)) {
                          setPlaylistsIfChanged(migrateLegacyPlaylistTracks(updatedPlaylists, tracksRef.current));
                      }
                  } catch (error) {
                      console.warn('Failed to read playlists from another tab:', error);
                  }
              }
          }
      };

      window.addEventListener('huevify_sync', handleCustomSync);
      window.addEventListener('storage', handleStorageEvent);

      return () => {
          broadcastChannelRef.current?.close();
          window.removeEventListener('huevify_sync', handleCustomSync);
          window.removeEventListener('storage', handleStorageEvent);
      };
  }, [currentUser]);

  // --- Fallback Auto-Polling when Artist Hub is open (Realtime handles instant updates) ---
  useEffect(() => {
    if (!isArtistHubOpen) return;

    reloadArtistAndModerationData();

    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      reloadArtistAndModerationData();
    }, 5 * 60 * 1000);

    return () => clearInterval(interval);
  }, [isArtistHubOpen]);

  // --- Live Lyrics Sync from Supabase track_lyrics table ---
  useEffect(() => {
    if (!currentTrack || !isSupabaseConfigured()) return;
    if (currentTrack.syncedLyrics && currentTrack.syncedLyrics.length > 0) return;
    let isCancelled = false;

    const syncLiveLyrics = async () => {
      try {
        const live = await SupabaseService.fetchLyrics({
          hueq: currentTrack.hueq,
          trackId: currentTrack.id
        });
        if (!isCancelled && live && (live.lyrics || live.syncedLyrics)) {
          setCurrentTrack(prev => {
            if (!prev || (prev.id !== currentTrack.id && prev.hueq !== currentTrack.hueq)) return prev;
            return {
              ...prev,
              lyrics: live.lyrics || prev.lyrics,
              syncedLyrics: live.syncedLyrics || prev.syncedLyrics
            };
          });
        }
      } catch (e) {
        // silent fallback
      }
    };

    syncLiveLyrics();

    return () => {
      isCancelled = true;
    };
  }, [currentTrack?.id, currentTrack?.hueq]);

  const notifySync = (
    type: 'PLAYLISTS_UPDATE' | 'TRACKS_UPDATE' | 'ARTIST_DATA_UPDATE' | 'SETTINGS_UPDATE',
    payload?: unknown
  ) => {
      try {
          broadcastChannelRef.current?.postMessage({ type, payload });
      } catch (e) {
          console.error("Failed to notify sync", e);
      }
  };

  // --- Global Play Count Incremental Synchronization (00:00, 00:15, 00:30, 00:45...) ---
  useEffect(() => {
    if (!isSupabaseConfigured() || !currentUser?.id) return;
    let active = true;
    let timeoutId: number | null = null;

    const syncPlaysIfSlotStale = async () => {
      if (!active) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

      const currentSlot = getCurrentQuarterHourSlotMs();
      const lastSync = StorageService.load<number>(TRACK_PLAYS_SYNC_AT_KEY, 0);
      const hasV2 = hasConfirmedV2PlaysCache();
      if (hasV2 && lastSync >= currentSlot) return;

      if (!hasV2) {
        setTrackPlaysStatus('loading');
      }

      try {
        const stored = StorageService.load<Record<string, number>>('huevify_plays', {});
        const synced = await SupabaseService.syncTrackPlaysIncremental(hasV2 ? stored : {});
        if (!active) return;
        if (!synced) {
          if (!hasConfirmedV2PlaysCache()) {
            setTrackPlaysStatus('error');
          }
          return;
        }
        StorageService.save(TRACK_PLAYS_SYNC_AT_KEY, Date.now());
        setTrackPlaysStatus('ready');
        const nextPlays = synced.plays;
        StorageService.save('huevify_plays', nextPlays);
        setTracks(prev => prev.map(t => ({
          ...t,
          plays: getPlaysForTrack(t, nextPlays),
          playsConfirmed: true
        })));
      } catch (e) {
        console.warn("Background track plays sync error:", e);
        if (active && !hasConfirmedV2PlaysCache()) {
          setTrackPlaysStatus('error');
        }
      }
    };

    const scheduleNextSlot = () => {
      if (!active) return;
      const delay = Math.max(1000, getNextQuarterHourSlotMs() - Date.now() + 250);
      timeoutId = window.setTimeout(async () => {
        await syncPlaysIfSlotStale();
        scheduleNextSlot();
      }, delay);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncPlaysIfSlotStale();
      }
    };

    scheduleNextSlot();
    window.addEventListener('online', syncPlaysIfSlotStale);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      active = false;
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      window.removeEventListener('online', syncPlaysIfSlotStale);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [currentUser?.id]); 

  // --- Logic to Refresh Library (Merge Static + Dynamic Data) ---
  const refreshLibrary = (
    requests: ReleaseRequest[],
    storedPlays?: Record<string, number>,
    options?: { playsConfirmed?: boolean }
  ) => {
      try {
          const { tracks: initialTracks, albums: initialAlbums } = generateInitialData();
          const plays: Record<string, number> = {
              ...(storedPlays || StorageService.load<Record<string, number>>('huevify_plays', {}))
          };
          const loadedDeletedLegacyAlbums = StorageService.load<string[]>('huevify_deleted_legacy', []);
          const deletedLegacyAlbums = Array.isArray(loadedDeletedLegacyAlbums) ? loadedDeletedLegacyAlbums : [];
          
          const loadedDeletedLegacyTracks = StorageService.load<string[]>('huevify_deleted_legacy_tracks', []);
          const deletedLegacyTracks = Array.isArray(loadedDeletedLegacyTracks) ? loadedDeletedLegacyTracks : [];
          
          // Identify tracks that belong to deleted legacy albums
          const deletedLegacyTrackIdsFromAlbums = new Set<string>();
          initialAlbums.forEach(alb => {
              if (deletedLegacyAlbums.includes(alb.id)) {
                  alb.trackIds.forEach(tid => deletedLegacyTrackIdsFromAlbums.add(tid));
              }
          });

          // Filter out deleted legacy albums, tracks, and any test artifacts
          let mergedTracks = initialTracks.filter(t => 
              !isTestTrack(t) &&
              !deletedLegacyTrackIdsFromAlbums.has(t.id) && 
              !deletedLegacyTracks.includes(t.id)
          ); 
          let mergedAlbums = initialAlbums.filter(a => 
              !isTestAlbum(a) &&
              !deletedLegacyAlbums.includes(a.id)
          );
          
          const artistSet = new Set(mergedAlbums.map(a => a.artist));

          let validRequests = (Array.isArray(requests) ? requests : []).filter(req => {
              if (!req || !req.tracks) return false;
              if (isTestAlbum(req)) return false;
              return true;
          });

          // Chronological sorting so earlier releases (e.g. single with plays) are processed before subsequent releases (e.g. album)
          const sortedRequests = [...validRequests].sort((a, b) => {
              const timeA = new Date(a.submissionTime || a.releaseDate).getTime() || 0;
              const timeB = new Date(b.submissionTime || b.releaseDate).getTime() || 0;
              return timeA - timeB;
          });

          // Pre-build index of known tracks across initial data & all requests to find existing tracks regardless of release order
          const knownTrackByHueq = new Map<string, Track>();
          const knownTrackById = new Map<string, Track>();
          const hueqPlaysMap = new Map<string, number>();

          initialTracks.forEach(t => {
              knownTrackById.set(t.id, t);
              const code = (t.hueq || '').trim().toUpperCase();
              if (code) {
                  knownTrackByHueq.set(code, t);
                  const p = Math.max(t.plays || 0, plays[t.id] || 0);
                  hueqPlaysMap.set(code, Math.max(hueqPlaysMap.get(code) || 0, p));
              }
          });

          // Keep identities from the current library available while rebuilding it.
          // A live track can outlast the release request that originally introduced it.
          tracks.forEach(t => {
              knownTrackById.set(t.id, t);
              const code = (t.hueq || '').trim().toUpperCase();
              if (code) {
                  const knownTrack = knownTrackByHueq.get(code);
                  if (!knownTrack || (t.plays || 0) > (knownTrack.plays || 0)) {
                      knownTrackByHueq.set(code, t);
                  }
                  const p = Math.max(t.plays || 0, plays[t.id] || 0);
                  hueqPlaysMap.set(code, Math.max(hueqPlaysMap.get(code) || 0, p));
              }
          });

          const trackIdsByHueq = new Map<string, string>();
          knownTrackByHueq.forEach((track, code) => trackIdsByHueq.set(code, track.id));
          const requestsByTrackOrder = [...validRequests].sort((a, b) => {
              const timeA = new Date(a.submissionTime || a.releaseDate).getTime() || 0;
              const timeB = new Date(b.submissionTime || b.releaseDate).getTime() || 0;
              return timeA - timeB;
          });
          const normalizedRequestsById = new Map<string, ReleaseRequest>();
          const requestsWithAssignedTrackIds = new Set<string>();

          requestsByTrackOrder.forEach(req => {
              const normalizedTracks = req.tracks.map((track, idx) => {
                  const code = (track.existingHueq || track.generatedHueq || (track as any).hueq || '').trim().toUpperCase();
                  const matchedTrackId = code ? trackIdsByHueq.get(code) : undefined;
                  const trackId = matchedTrackId || track.id || (code ? getTrackIdFromHueq(code) : `dist_trk_${req.id}_${idx}`);
                  const previousPositionId = code && !req.isAnnouncement && !track.isEmpty && !track.isUnreleased && track.fileUrl
                      ? `dist_trk_${req.id}_${idx}`
                      : undefined;

                  if (code && req.status !== 'REJECTED' && !matchedTrackId) {
                      trackIdsByHueq.set(code, trackId);
                  }
                  const legacyIds = Array.from(new Set([
                      ...(track.legacyIds || []),
                      ...(LEGACY_TRACK_IDS_BY_HUEQ[code] || []),
                      ...(previousPositionId && previousPositionId !== trackId ? [previousPositionId] : []),
                      ...(track.id && track.id !== trackId ? [track.id] : [])
                  ])).filter(id => id !== trackId);
                  if (track.id !== trackId || legacyIds.length !== (track.legacyIds || []).length) {
                      requestsWithAssignedTrackIds.add(req.id);
                  }
                  return track.id === trackId && legacyIds.length === (track.legacyIds || []).length
                      ? track
                      : { ...track, id: trackId, legacyIds };
              });

              normalizedRequestsById.set(req.id, { ...req, tracks: normalizedTracks });
          });

          if (requestsWithAssignedTrackIds.size > 0) {
              const normalizedRequests = requests.map(req => normalizedRequestsById.get(req.id) || req);
              validRequests = validRequests.map(req => normalizedRequestsById.get(req.id) || req);
              setReleaseRequests(normalizedRequests);
              StorageService.save('huevify_release_requests', normalizedRequests);
              // IMPORTANT: Never auto-upsert full release rows from client-side ID normalization.
              // Doing so from a stale browser cache silently reverts newer audio URLs / metadata
              // in Supabase and can resurrect deleted releases.
          }

          validRequests.forEach(r => {
              (r.tracks || []).forEach((t, idx) => {
                  const code = (t.existingHueq || t.generatedHueq || (t as any).hueq || '').trim().toUpperCase();
                  const tid = t.id || `dist_trk_${r.id}_${idx}`;
                  const p = Math.max(
                      (t as any).plays || 0,
                      plays[tid] || 0,
                      ...(t.legacyIds || []).map(id => plays[id] || 0)
                  );
                  if (code) {
                      hueqPlaysMap.set(code, Math.max(hueqPlaysMap.get(code) || 0, p));
                  }
              });
          });

          Object.entries(plays).forEach(([k, p]) => {
              if (p > 0) {
                  const cleanK = k.trim().toUpperCase();
                  if (hueqPlaysMap.has(cleanK)) {
                      hueqPlaysMap.set(cleanK, Math.max(hueqPlaysMap.get(cleanK) || 0, p));
                  }
              }
          });

          sortedRequests.forEach(req => {
              // Safety check for malformed requests
              if (!req || !req.tracks) return;

              const isLive = req.status === 'LIVE';
              const releaseTimestamp = getReleaseTimestamp(req.releaseDate, req.releaseTime);
              const now = getGlobalNowMs();
              const isApprovedAndDue = req.status === 'APPROVED' && releaseTimestamp <= now && !req.isAnnouncement;
              
              // Expected release announcement check
              let isAnnouncementActive = false;
              if (req.isAnnouncement && (req.status === 'APPROVED' || req.status === 'LIVE')) {
                  let announcementTimestamp = 0;
                  if (req.announcementDate) {
                      announcementTimestamp = getReleaseTimestamp(req.announcementDate, req.announcementTime || "00:00");
                  }
                  const announcementDue = !announcementTimestamp || isNaN(announcementTimestamp) || announcementTimestamp <= now;
                  isAnnouncementActive = announcementDue;
              }

              if (isLive || isApprovedAndDue || isAnnouncementActive) {
                  artistSet.add(req.artistName);
                  if (req.additionalMainArtists) {
                      req.additionalMainArtists.forEach(a => artistSet.add(a));
                  }
                  
                  // Use ID from request. If it starts with 'a', it overrides a legacy album.
                  const albumId = req.id.startsWith('a') ? req.id : `dist_alb_${req.id}`;
                  
                  // Check if overriding existing album
                  const existingAlbumIndex = mergedAlbums.findIndex(a => a.id === albumId);
                  
                  const newAlbum: Album = {
                      id: albumId,
                      title: req.title,
                      artist: req.artistName,
                      covers: req.covers && req.covers.length > 0 ? req.covers : ["https://picsum.photos/300"],
                      trackIds: [],
                      year: extractReleaseDateParts(req.releaseDate)?.year || new Date(req.releaseDate).getFullYear(),
                      releaseDate: req.releaseDate,
                      releaseTime: req.releaseTime || "00:00",
                      recordLabel: req.label,
                      type: req.type,
                      mainArtists: req.additionalMainArtists || [],
                      genre: req.genre,
                      isUpcoming: isAnnouncementActive,
                      isAnnouncement: req.isAnnouncement,
                      announcementDate: req.announcementDate,
                      announcementTime: req.announcementTime,
                      hideTrackMetadata: req.hideTrackMetadata,
                      linkedAnnouncementId: req.linkedAnnouncementId ? (req.linkedAnnouncementId.startsWith('a') || req.linkedAnnouncementId.startsWith('dist_alb_') ? req.linkedAnnouncementId : `dist_alb_${req.linkedAnnouncementId}`) : undefined,
                      linkedAlbumId: req.linkedReleaseId ? (req.linkedReleaseId.startsWith('a') || req.linkedReleaseId.startsWith('dist_alb_') ? req.linkedReleaseId : `dist_alb_${req.linkedReleaseId}`) : undefined
                  };

                  const newTracksForThisAlbum: Track[] = [];

                  req.tracks.forEach((t, idx) => {
                      let trackId: string;
                      let existingTrack: Track | undefined;

                      const trackHueq = (t.existingHueq || t.generatedHueq || (t as any).hueq || '').trim().toUpperCase();

                      // 1. Try finding by explicit id
                      if (t.id) {
                          existingTrack = mergedTracks.find(mt => mt.id === t.id) || knownTrackById.get(t.id);
                      }

                      // 2. Try finding by HUEQ in mergedTracks
                      if (!existingTrack && trackHueq) {
                          existingTrack = mergedTracks.find(mt => mt.hueq && mt.hueq.trim().toUpperCase() === trackHueq);
                      }

                      // 3. Try finding by HUEQ in known pre-existing tracks
                      if (!existingTrack && trackHueq) {
                          existingTrack = knownTrackByHueq.get(trackHueq);
                      }

                      // 4. Try finding across other release requests
                      if (!existingTrack && trackHueq) {
                          for (const otherReq of validRequests) {
                              if (otherReq.id === req.id) continue;
                              const otherIdx = (otherReq.tracks || []).findIndex(ot => 
                                  (ot.existingHueq || ot.generatedHueq || (ot as any).hueq || '').trim().toUpperCase() === trackHueq
                              );
                              if (otherIdx !== -1) {
                                  const ot = otherReq.tracks[otherIdx];
                                  const candidateId = ot.id || `dist_trk_${otherReq.id}_${otherIdx}`;
                                  existingTrack = mergedTracks.find(mt => mt.id === candidateId);
                                  if (!existingTrack) {
                                      const otPlays = Math.max((ot as any).plays || 0, plays[candidateId] || 0, hueqPlaysMap.get(trackHueq) || 0);
                                      existingTrack = {
                                          id: candidateId,
                                          title: ot.title,
                                          artist: ot.artist || otherReq.artistName,
                                          album: otherReq.title,
                                          cover: otherReq.covers?.[0] || "https://picsum.photos/300",
                                          duration: ot.duration || 180,
                                          url: ot.fileUrl,
                                          plays: otPlays,
                                          genre: ot.genre || otherReq.genre,
                                          explicit: ot.explicit,
                                          feat: ot.feat,
                                          hueq: trackHueq,
                                          mainArtists: ot.mainArtists || [],
                                          lyrics: ot.lyrics,
                                          syncedLyrics: ot.syncedLyrics
                                      };
                                      mergedTracks.push(existingTrack);
                                  }
                                  break;
                              }
                          }
                      }

                      if (existingTrack) {
                          trackId = existingTrack.id;
                          // Use the existing track directly - DO NOT create a new track!
                          newAlbum.trackIds.push(trackId);

                          const canonicalPlays = Math.max(
                              existingTrack.plays || 0,
                              plays[trackId] || 0,
                              trackHueq ? (hueqPlaysMap.get(trackHueq) || 0) : 0,
                              (t as any).plays || 0,
                              ...(t.legacyIds || []).map(id => plays[id] || 0)
                          );
                          existingTrack.plays = canonicalPlays;
                          plays[trackId] = canonicalPlays;

                          const trackIndex = mergedTracks.findIndex(tr => tr.id === trackId);
                          if (trackIndex !== -1) {
                              mergedTracks[trackIndex] = {
                                  ...mergedTracks[trackIndex],
                                  plays: canonicalPlays,
                                  legacyIds: Array.from(new Set([
                                      ...(mergedTracks[trackIndex].legacyIds || []),
                                      ...(t.legacyIds || [])
                                  ])).filter(id => id !== trackId),
                                  isUnreleased: false,
                                  lyrics: t.lyrics || mergedTracks[trackIndex].lyrics,
                                  syncedLyrics: t.syncedLyrics || mergedTracks[trackIndex].syncedLyrics
                              };
                          } else {
                              mergedTracks.push(existingTrack);
                          }

                          knownTrackById.set(trackId, existingTrack);
                          if (trackHueq) knownTrackByHueq.set(trackHueq, existingTrack);
                      } else {
                          // Brand new track for this release
                          trackId = t.id || (trackHueq ? getTrackIdFromHueq(trackHueq) : `dist_trk_${req.id}_${idx}`);
                          const releaseLevelArtists = req.additionalMainArtists || [];
                          const trackLevelArtists = t.mainArtists || [];
                          const combinedMainArtists = Array.from(new Set([...releaseLevelArtists, ...trackLevelArtists]));

                          const isUnreleasedTrack = isAnnouncementActive || Boolean(t.isEmpty) || Boolean(t.isUnreleased) || !t.fileUrl;
                          const initialTrackPlays = Math.max(
                              (t as any).plays || 0,
                              plays[trackId] || 0,
                              trackHueq ? (hueqPlaysMap.get(trackHueq) || 0) : 0
                          );
                          if (initialTrackPlays > 0) {
                              plays[trackId] = initialTrackPlays;
                          }

                          const newTrackItem: Track = {
                              id: trackId,
                              title: (isAnnouncementActive && req.hideTrackMetadata) ? `Track ${idx + 1}` : t.title,
                              artist: (isAnnouncementActive && req.hideTrackMetadata) ? req.artistName : (t.artist || req.artistName),
                              album: req.title,
                              cover: req.covers && req.covers.length > 0 ? req.covers[0] : "https://picsum.photos/300", 
                              duration: t.duration || 0, 
                              url: isUnreleasedTrack ? "" : t.fileUrl, 
                              plays: initialTrackPlays,
                              genre: t.genre || req.genre,
                              explicit: (isAnnouncementActive && req.hideTrackMetadata) ? false : t.explicit,
                              feat: (isAnnouncementActive && req.hideTrackMetadata) ? undefined : t.feat,
                              hueq: (isAnnouncementActive || isUnreleasedTrack) ? undefined : (t.generatedHueq || t.existingHueq),
                              legacyIds: (t.legacyIds || []).filter(id => id !== trackId),
                              mainArtists: (isAnnouncementActive && req.hideTrackMetadata) ? [] : combinedMainArtists,
                              isUnreleased: isUnreleasedTrack,
                              lyrics: t.lyrics,
                              syncedLyrics: t.syncedLyrics
                          };

                          newTracksForThisAlbum.push(newTrackItem);
                          newAlbum.trackIds.push(trackId);
                          knownTrackById.set(trackId, newTrackItem);
                          if (trackHueq) knownTrackByHueq.set(trackHueq, newTrackItem);
                      }
                  });

                  if (existingAlbumIndex !== -1) {
                      mergedAlbums[existingAlbumIndex] = newAlbum;
                      mergedTracks.push(...newTracksForThisAlbum);
                  } else {
                      mergedAlbums.push(newAlbum);
                      mergedTracks.push(...newTracksForThisAlbum);
                  }
              }
          });

          // Cross-link Announcement albums and Real albums
          mergedAlbums.forEach(alb => {
              if (alb.isAnnouncement || alb.isUpcoming) {
                  if (!alb.linkedAlbumId) {
                      const annBaseId = alb.id.replace('dist_alb_', '');
                      const matchingRealAlbum = mergedAlbums.find(other => 
                          !other.isAnnouncement && !other.isUpcoming &&
                          (other.linkedAnnouncementId === alb.id || other.linkedAnnouncementId === annBaseId || (other as any).linkedAnnouncementId === `dist_alb_${annBaseId}`)
                      );
                      if (matchingRealAlbum) {
                          alb.linkedAlbumId = matchingRealAlbum.id;
                      }
                  }
              } else {
                  if (!alb.linkedAnnouncementId) {
                      const realBaseId = alb.id.replace('dist_alb_', '');
                      const matchingAnnAlbum = mergedAlbums.find(other => 
                          (other.isAnnouncement || other.isUpcoming) &&
                          (other.linkedAlbumId === alb.id || other.linkedAlbumId === realBaseId || (other as any).linkedAlbumId === `dist_alb_${realBaseId}`)
                      );
                      if (matchingAnnAlbum) {
                          alb.linkedAnnouncementId = matchingAnnAlbum.id;
                      }
                  }
              }
          });

          // Pre-save auto-transfer: if an announcement's countdown has passed and it has a linked real album,
          // ensure the user's library contains the real album
          if (currentUser && likedAlbumIds.length > 0) {
              let preSaveTransferred = false;
              let updatedLiked = [...likedAlbumIds];
              mergedAlbums.forEach(alb => {
                  if ((alb.isAnnouncement || alb.isUpcoming) && alb.linkedAlbumId) {
                      const releaseTs = getReleaseTimestamp(alb.releaseDate, alb.releaseTime);
                      if (!isNaN(releaseTs) && releaseTs <= Date.now()) {
                          const annId = alb.id;
                          const annBaseId = alb.id.replace('dist_alb_', '');
                          const realId = alb.linkedAlbumId;
                          if ((updatedLiked.includes(annId) || updatedLiked.includes(annBaseId)) && !updatedLiked.includes(realId)) {
                              updatedLiked.push(realId);
                              preSaveTransferred = true;
                          }
                      }
                  }
              });
              if (preSaveTransferred) {
                  setLikedAlbumIds(updatedLiked);
                  StorageService.save(`huevify_liked_albums_${currentUser.id}`, updatedLiked);
                  if (isSupabaseConfigured()) {
                      SupabaseService.saveUserPreferences(currentUser.id, { likedAlbumIds: updatedLiked }).catch(e => console.warn('Supabase liked albums sync error:', e));
                  }
              }
          }

          // Unique Tracks (Prevent duplicates if refresh called multiple times awkwardly)
          const uniqueTracks = Array.from(new Map(mergedTracks.map(item => [item.id, item])).values());

          // Final unification pass for any track with HUEQ code
          const finalHueqPlaysMap = new Map<string, number>();
          uniqueTracks.forEach(t => {
              const code = (t.hueq || '').trim().toUpperCase();
              if (code) {
                  const p = Math.max(t.plays || 0, plays[t.id] || 0, hueqPlaysMap.get(code) || 0);
                  finalHueqPlaysMap.set(code, Math.max(finalHueqPlaysMap.get(code) || 0, p));
              }
          });

          const isV2Synced = !isSupabaseConfigured() || Boolean(options?.playsConfirmed) || hasConfirmedV2PlaysCache();
          const tracksWithPlays = uniqueTracks.map(t => {
              const code = (t.hueq || '').trim().toUpperCase();
              const hueqCanonicalId = code ? getTrackIdFromHueq(code) : '';
              let effectivePlays = Math.max(
                  t.plays || 0,
                  plays[t.id] || 0,
                  ...(t.legacyIds || []).map(id => plays[id] || 0),
                  code ? (plays[code] || 0) : 0,
                  hueqCanonicalId ? (plays[hueqCanonicalId] || 0) : 0
              );
              if (code && finalHueqPlaysMap.has(code)) {
                  effectivePlays = Math.max(effectivePlays, finalHueqPlaysMap.get(code)!);
              }
              const hadStoredEntry = hasPlayEntryForTrack(t, plays);
              const isConfirmed = isV2Synced || hadStoredEntry || effectivePlays > 0 || Boolean(t.playsConfirmed);
              if (isConfirmed) {
                  plays[t.id] = effectivePlays;
              }
              return {
                  ...t,
                  plays: effectivePlays,
                  playsConfirmed: isConfirmed
              };
          });

          StorageService.save('huevify_plays', plays);

          setTracks(tracksWithPlays);
          setAlbums(mergedAlbums);
          setExistingArtists(Array.from(artistSet));
      } catch (e) {
          console.error("Failed to refresh library", e);
          const { tracks: fallbackTracks } = generateInitialData();
          setTracks(fallbackTracks);
      }
  };

  const cloudSyncedUserRef = useRef<string | null>(null);
  const [isLocalReady, setIsLocalReady] = useState(false);

  // --- Local Cache Initialization (Zero Network Blocking) ---
  useEffect(() => {
    let isMounted = true;
    const initLocal = async () => {
      try {
        await Promise.all([
          StorageService.init(),
          syncGlobalServerTime(1200).catch(() => false)
        ]);
        if (!isMounted) return;

        // 1. Load User
        const storedSessionUser = StorageService.load<User | null>('huevify_current_user', null);
        const sessionUser = storedSessionUser ? { ...storedSessionUser, password: '' } : null;
        if (sessionUser) setCurrentUser(sessionUser);
        if (storedSessionUser?.password) StorageService.save('huevify_current_user', sessionUser);

        // 2. Load Cached Global Data
        const savedArtistAccounts = StorageService.load<ArtistAccount[]>('huevify_artist_accounts', [])
          .filter(a => !isTestArtist(a))
          .map(account => ({ ...account, password: '' }));
        setArtistAccounts(savedArtistAccounts);
        StorageService.save('huevify_artist_accounts', savedArtistAccounts);

        const loadedReleaseRequests = StorageService.load<ReleaseRequest[]>('huevify_release_requests', []).filter(r => !isTestAlbum(r));
        const savedReleaseRequests = Array.isArray(loadedReleaseRequests) ? loadedReleaseRequests : [];
        setReleaseRequests(savedReleaseRequests);

        const savedProfileRequests = StorageService.load<ProfileEditRequest[]>('huevify_profile_requests', []).filter(pr => {
          const name = (pr.artistName || '').trim().toLowerCase();
          return !['the algorithms', 'binary beats', 'null pointer', 'stack overflow'].includes(name);
        });
        setProfileEditRequests(savedProfileRequests);

        const loadedDeletedLegacy = StorageService.load<string[]>('huevify_deleted_legacy', []);
        const savedDeletedLegacy = Array.isArray(loadedDeletedLegacy) ? loadedDeletedLegacy : [];
        setDeletedLegacyIds(savedDeletedLegacy);

        const storedMod = StorageService.load<ModeratorAccount | null>('huevify_moderator', null);
        const mod = storedMod ? { ...storedMod, password: '' } : null;
        setHasModerator(!!mod);
        if (storedMod?.password) StorageService.save('huevify_moderator', mod);

        // Load Artist/Mod Session
        const sessionArtist = StorageService.load<ArtistAccount | null>('huevify_current_artist', null);
        if (sessionArtist && !isTestArtist(sessionArtist)) {
          const safeSession = { ...sessionArtist, password: '' };
          setCurrentArtist(safeSession);
          if (sessionArtist.password) StorageService.save('huevify_current_artist', safeSession);
        } else if (sessionArtist) {
          setCurrentArtist(null);
          StorageService.save('huevify_current_artist', null);
        }

        const storedSessionMod = StorageService.load<ModeratorAccount | null>('huevify_current_moderator', null);
        const sessionMod = storedSessionMod ? { ...storedSessionMod, password: '' } : null;
        if (sessionMod) setCurrentModerator(sessionMod);
        if (storedSessionMod?.password) StorageService.save('huevify_current_moderator', sessionMod);

        // Initial Lib Refresh from IndexedDB/localStorage cache
        refreshLibrary(savedReleaseRequests);
        if (!isSupabaseConfigured() || hasConfirmedV2PlaysCache()) {
          setTrackPlaysStatus('ready');
        } else {
          setTrackPlaysStatus('loading');
        }
        const cachedMonthly = StorageService.load<CachedMonthlyTrackPlays | null>(MONTHLY_PLAY_CACHE_KEY, null);
        if (!isSupabaseConfigured() || (cachedMonthly && cachedMonthly.cachedAt > 0)) {
          setMonthlyPlaysStatus('ready');
        } else {
          setMonthlyPlaysStatus('loading');
        }

        // Load Local Playlists
        const savedPlaylists = StorageService.load<Playlist[]>('huevify_playlists', []);
        const initialPlaylists = ensureUserLikedPlaylist(savedPlaylists, sessionUser);
        setPlaylists(initialPlaylists);
        StorageService.save('huevify_playlists', initialPlaylists);

        const initialVolume = StorageService.load<number>('huevify_volume', 1);
        audioRefA.current.volume = toAudioVolume(initialVolume);
        audioRefB.current.volume = toAudioVolume(initialVolume);
      } catch (e) {
        console.error("Local initialization failed", e);
      } finally {
        if (isMounted) {
          setIsLocalReady(true);
          setIsInitialized(true);
        }
      }
    };

    initLocal();

    return () => {
      isMounted = false;
    };
  }, []);

  // --- Global Server Time Sync (keeps release availability immune to device clock changes) ---
  useEffect(() => {
    const unsubscribe = subscribeGlobalTimeSync(() => {
      if (releaseRequestsRef.current.length > 0) {
        refreshLibrary(releaseRequestsRef.current);
      }
    });

    const resyncTime = () => {
      void syncGlobalServerTime(1500, true);
    };

    const intervalId = window.setInterval(resyncTime, 5 * 60 * 1000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') resyncTime();
    };
    window.addEventListener('focus', resyncTime);
    window.addEventListener('online', resyncTime);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    return () => {
      unsubscribe();
      window.clearInterval(intervalId);
      window.removeEventListener('focus', resyncTime);
      window.removeEventListener('online', resyncTime);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
    };
  }, []);

  // --- Supabase Cloud Sync (Authenticated Sessions Only, Incremental & Cached) ---
  useEffect(() => {
    if (!isLocalReady) return;
    if (!currentUser?.id) {
      cloudSyncedUserRef.current = null;
      setCloudCatalogSyncedUserId(null);
      return;
    }
    if (!isSupabaseConfigured()) {
      setCloudCatalogSyncedUserId(currentUser.id);
      return;
    }
    if (cloudSyncedUserRef.current === currentUser.id) return;

    cloudSyncedUserRef.current = currentUser.id;
    let isMounted = true;
    const activeUserId = currentUser.id;

    const syncCloud = async () => {
      try {
        const releaseCursor = StorageService.load<number>('huevify_release_catalog_cursor', 0);
        const artistCursor = StorageService.load<number>('huevify_artist_catalog_cursor', 0);
        const playlistCursorKey = `huevify_playlist_catalog_cursor_${activeUserId}`;
        const playlistCursor = StorageService.load<number>(playlistCursorKey, 0);

        const isFresh = (key: string, ttlMs: number) =>
          Date.now() - StorageService.load<number>(`huevify_sync_${key}_at`, 0) < ttlMs;

        const savedReleaseRequests = StorageService.load<ReleaseRequest[]>('huevify_release_requests', []).filter(r => !isTestAlbum(r));
        const savedArtistAccounts = StorageService.load<ArtistAccount[]>('huevify_artist_accounts', []).filter(a => !isTestArtist(a));
        const initialPlaylists = ensureUserLikedPlaylist(StorageService.load<Playlist[]>('huevify_playlists', []), currentUser);
        const localPlays = StorageService.load<Record<string, number>>('huevify_plays', {});
        const localDailyChart = StorageService.load<DailyChartTrack[]>('huevify_daily_chart', []);
        const localWeeklyChart = StorageService.load<WeeklyChartTrack[]>('huevify_weekly_chart', []);

        const currentQuarterSlot = getCurrentQuarterHourSlotMs();
        const hasV2PlaysCache = hasConfirmedV2PlaysCache();
        const freshModerator = isFresh('moderator_exists', 6 * 60 * 60 * 1000);
        const freshTrackPlays =
          hasV2PlaysCache &&
          Object.keys(localPlays).length > 0 &&
          StorageService.load<number>(TRACK_PLAYS_SYNC_AT_KEY, 0) >= currentQuarterSlot;
        const freshDailyChart = localDailyChart.length > 0 && isFresh('daily_chart', 15 * 60 * 1000);
        const freshWeeklyChart = localWeeklyChart.length > 0 && isFresh('weekly_chart', 15 * 60 * 1000);

        if (!hasV2PlaysCache) {
          setTrackPlaysStatus('loading');
        }

        const sessionArtist = StorageService.load<ArtistAccount | null>('huevify_current_artist', null);
        const sessionMod = StorageService.load<ModeratorAccount | null>('huevify_current_moderator', null);
        const needsModerationSync = Boolean(sessionArtist || sessionMod || currentArtist || currentModerator || isArtistHubOpen);
        const freshProfileRequests = !needsModerationSync || isFresh('profile_requests', 5 * 60 * 1000);
        const freshVerifications = !needsModerationSync || isFresh('verifications', 5 * 60 * 1000);
        const freshEditorialPlaylists = isFresh('editorial_playlists', 2 * 60 * 1000);
        const freshEditorialSubs = !needsModerationSync || isFresh('editorial_subs', 2 * 60 * 1000);
        const editorialSubArtistFilter = (sessionMod || currentModerator) ? undefined : (currentArtist?.id || sessionArtist?.id);

        const [
          remoteCatalog,
          remoteArtistCatalog,
          remotePlaylistCatalog,
          remoteModExists,
          remotePlaysSync,
          remoteDailyChart,
          remoteWeeklyChart,
          remoteProfileRequests,
          remoteVerifications,
          remoteEditorialPls,
          remoteEditorialSubs
        ] = await Promise.all([
          SupabaseService.syncReleaseCatalog(savedReleaseRequests, releaseCursor),
          SupabaseService.syncArtistCatalog(savedArtistAccounts, artistCursor),
          SupabaseService.syncPlaylistCatalog(initialPlaylists, playlistCursor, activeUserId),
          freshModerator ? Promise.resolve(null) : SupabaseService.checkModeratorExists(),
          freshTrackPlays ? Promise.resolve(null) : SupabaseService.syncTrackPlaysIncremental(hasV2PlaysCache ? localPlays : {}),
          freshDailyChart
            ? Promise.resolve({
                chart: localDailyChart,
                snapshot: StorageService.load<Record<string, number>>('huevify_chart_snapshot', {}),
                lastUpdate: StorageService.load<string | null>('huevify_last_chart_update', null)
              })
            : SupabaseService.fetchDailyChart(),
          freshWeeklyChart
            ? Promise.resolve({
                chart: localWeeklyChart,
                snapshot: StorageService.load<Record<string, number>>('huevify_weekly_chart_snapshot', {}),
                lastUpdate: StorageService.load<string | null>('huevify_last_weekly_chart_update', null)
              })
            : SupabaseService.fetchWeeklyChart(),
          freshProfileRequests ? Promise.resolve(null) : SupabaseService.fetchProfileEditRequests(),
          freshVerifications ? Promise.resolve(null) : SupabaseService.fetchArtistVerificationRequests(),
          freshEditorialPlaylists ? Promise.resolve(null) : SupabaseService.fetchEditorialPlaylists(),
          freshEditorialSubs ? Promise.resolve(null) : SupabaseService.fetchEditorialPlaylistSubmissions(editorialSubArtistFilter)
        ]);

        if (!isMounted) return;

        // Sync track plays incrementally
        const mergedPlays: Record<string, number> = { ...localPlays };
        let playsSyncedSuccessfully = freshTrackPlays;
        let playsDidChange = false;

        if (remotePlaysSync) {
          Object.entries(remotePlaysSync.plays).forEach(([tid, count]) => {
            mergedPlays[tid] = Math.max(mergedPlays[tid] || 0, count);
          });
          StorageService.save('huevify_plays', mergedPlays);
          StorageService.save(TRACK_PLAYS_SYNC_AT_KEY, Date.now());
          setTrackPlaysStatus('ready');
          playsSyncedSuccessfully = true;
          playsDidChange = remotePlaysSync.changed || !hasV2PlaysCache;
        } else if (freshTrackPlays && remoteCatalog !== null && remoteCatalog.changed) {
          // If catalog updated inside current slot, fetch delta once for any newly introduced tracks
          const hasUnseenTracks = remoteCatalog.releases.some(req =>
            (req.tracks || []).some((dt, idx) => {
              const code = (dt.existingHueq || dt.generatedHueq || (dt as any).hueq || '').trim().toUpperCase();
              const tid = dt.id || (code ? getTrackIdFromHueq(code) : `dist_trk_${req.id}_${idx}`);
              return mergedPlays[tid] === undefined;
            })
          );
          if (hasUnseenTracks) {
            const deltaForNewReleases = await SupabaseService.syncTrackPlaysIncremental(mergedPlays);
            if (!isMounted) return;
            if (deltaForNewReleases) {
              Object.entries(deltaForNewReleases.plays).forEach(([tid, count]) => {
                mergedPlays[tid] = Math.max(mergedPlays[tid] || 0, count);
              });
              StorageService.save('huevify_plays', mergedPlays);
              StorageService.save(TRACK_PLAYS_SYNC_AT_KEY, Date.now());
              playsDidChange = playsDidChange || deltaForNewReleases.changed;
            }
          }
          setTrackPlaysStatus('ready');
        } else if (freshTrackPlays) {
          setTrackPlaysStatus('ready');
        } else if (!hasConfirmedV2PlaysCache()) {
          setTrackPlaysStatus('error');
        }

        if (remoteDailyChart && Array.isArray(remoteDailyChart.chart) && remoteDailyChart.chart.length > 0) {
          if (remoteDailyChart.snapshot) {
            StorageService.save('huevify_chart_snapshot', remoteDailyChart.snapshot);
          }
          if (remoteDailyChart.lastUpdate) {
            StorageService.save('huevify_last_chart_update', remoteDailyChart.lastUpdate);
          }
          StorageService.save('huevify_daily_chart', remoteDailyChart.chart);
          if (!freshDailyChart) StorageService.save('huevify_sync_daily_chart_at', Date.now());
          setDailyChart(remoteDailyChart.chart);

          const latestPt = getLatestPublicationPoint();
          const ranksComputedAt = StorageService.load<string>('huevify_chart_ranks_computed_at', '');
          const hasAllRanks = remoteDailyChart.chart.every(t => t.rankChange !== undefined);
          if ((!hasAllRanks || ranksComputedAt !== latestPt.toISOString()) && tracksRef.current.length > 0) {
            computeRankChangesFromSupabaseLogs(remoteDailyChart.chart, latestPt, tracksRef.current).then(enriched => {
              if (!isMounted) return;
              StorageService.save('huevify_daily_chart', enriched);
              setDailyChart(enriched);
            });
          }
        }

        if (remoteWeeklyChart && Array.isArray(remoteWeeklyChart.chart) && remoteWeeklyChart.chart.length > 0) {
          if (remoteWeeklyChart.snapshot) {
            StorageService.save('huevify_weekly_chart_snapshot', remoteWeeklyChart.snapshot);
          }
          if (remoteWeeklyChart.lastUpdate) {
            StorageService.save('huevify_last_weekly_chart_update', remoteWeeklyChart.lastUpdate);
          }
          StorageService.save('huevify_weekly_chart', remoteWeeklyChart.chart);
          if (!freshWeeklyChart) StorageService.save('huevify_sync_weekly_chart_at', Date.now());
          setWeeklyChart(remoteWeeklyChart.chart);

          const latestWeeklyPt = getLatestWeeklyPublicationPoint();
          const weeklyRanksComputedAt = StorageService.load<string>('huevify_weekly_chart_ranks_computed_at', '');
          const hasAllWeeklyRanks = remoteWeeklyChart.chart.every(t => t.rankChange !== undefined);
          if ((!hasAllWeeklyRanks || weeklyRanksComputedAt !== latestWeeklyPt.toISOString()) && tracksRef.current.length > 0) {
            computeRankChangesFromSupabaseLogs(remoteWeeklyChart.chart, latestWeeklyPt, tracksRef.current, {
              cycleDurationMs: 7 * 24 * 60 * 60 * 1000,
              cachePrefix: 'huevify_prev_weekly_top25_cache_v1',
              ranksComputedAtKey: 'huevify_weekly_chart_ranks_computed_at',
              prevChartKey: 'huevify_previous_weekly_chart',
              isWeekly: true
            }).then(enriched => {
              if (!isMounted) return;
              StorageService.save('huevify_weekly_chart', enriched);
              setWeeklyChart(enriched);
            });
          }
        }

        if (remoteCatalog !== null && remoteCatalog.changed) {
          const filtered = remoteCatalog.releases.filter(r => !isTestAlbum(r));
          setReleaseRequests(filtered);
          StorageService.save('huevify_release_requests', filtered);
          StorageService.save('huevify_release_catalog_cursor', remoteCatalog.cursor);
          refreshLibrary(filtered, mergedPlays, { playsConfirmed: playsSyncedSuccessfully });
        } else if (playsDidChange) {
          refreshLibrary(savedReleaseRequests, mergedPlays, { playsConfirmed: playsSyncedSuccessfully });
        } else if (!hasV2PlaysCache && playsSyncedSuccessfully) {
          refreshLibrary(savedReleaseRequests, mergedPlays, { playsConfirmed: true });
        }

        if (remoteArtistCatalog !== null && remoteArtistCatalog.changed) {
          const filtered = remoteArtistCatalog.artists.filter(a => !isTestArtist(a));
          setArtistAccounts(filtered);
          StorageService.save('huevify_artist_accounts', filtered);
          StorageService.save('huevify_artist_catalog_cursor', remoteArtistCatalog.cursor);
          syncCurrentArtistFromAccounts(filtered);
        }

        if (remoteProfileRequests !== null) {
          setProfileEditRequests(remoteProfileRequests);
          StorageService.save('huevify_profile_requests', remoteProfileRequests);
          StorageService.save('huevify_sync_profile_requests_at', Date.now());
        }

        if (remoteVerifications !== null) {
          setVerificationRequests(remoteVerifications);
          StorageService.save('huevify_verification_requests', remoteVerifications);
          StorageService.save('huevify_sync_verifications_at', Date.now());
        }

        if (remoteEditorialPls !== null) {
          setEditorialPlaylists(remoteEditorialPls);
          StorageService.save('huevify_editorial_playlists', remoteEditorialPls);
          StorageService.save('huevify_sync_editorial_playlists_at', Date.now());
        }

        if (remoteEditorialSubs !== null) {
          setEditorialSubmissions(remoteEditorialSubs);
          StorageService.save('huevify_editorial_submissions', remoteEditorialSubs);
          StorageService.save('huevify_sync_editorial_subs_at', Date.now());
        }

        if (remotePlaylistCatalog !== null && remotePlaylistCatalog.changed) {
          const localPls = StorageService.load<Playlist[]>('huevify_playlists', initialPlaylists);
          const plsMap = new Map<string, Playlist>();
          localPls.forEach(p => plsMap.set(p.id, p));
          remotePlaylistCatalog.playlists.forEach(p => {
            const existing = plsMap.get(p.id);
            if (existing) {
              const mergedTracks = Array.from(new Set([...(existing.tracks || []), ...(p.tracks || [])]));
              plsMap.set(p.id, { ...p, tracks: mergedTracks });
            } else {
              plsMap.set(p.id, p);
            }
          });
          const mergedPls = ensureUserLikedPlaylist(
            Array.from(plsMap.values()).sort(comparePlaylistsById),
            currentUser
          );
          setPlaylists(mergedPls);
          StorageService.save('huevify_playlists', mergedPls);
          StorageService.save(playlistCursorKey, remotePlaylistCatalog.cursor);
        }

        if (remoteModExists !== null) {
          setHasModerator(remoteModExists);
          StorageService.save('huevify_sync_moderator_exists_at', Date.now());
          if (!remoteModExists) {
            const localMod = StorageService.load<ModeratorAccount | null>('huevify_moderator', null);
            if (localMod) {
              SupabaseService.saveModeratorAccount(localMod).catch(e => console.warn('Sync mod to Supabase error:', e));
            }
          }
        }

        setIsSupabaseConnected(true);

        if ((sessionArtist || sessionMod || currentArtist || currentModerator) && !isFresh('media_cleanup', 60 * 60 * 1000)) {
          StorageService.save('huevify_sync_media_cleanup_at', Date.now());
          SupabaseService.processPendingMediaDeletions().then(result => {
            if (result.failed.length > 0) {
              console.warn('Pending media deletion retries remain:', result.failed);
            }
          }).catch(error => console.warn('Pending media deletion retry failed:', error));
        }
      } catch (supaErr) {
        console.warn("Supabase initial sync error:", supaErr);
        if (isMounted && !hasConfirmedV2PlaysCache()) {
          setTrackPlaysStatus('error');
        }
      } finally {
        if (isMounted) {
          setCloudCatalogSyncedUserId(activeUserId);
        }
      }
    };

    syncCloud();

    return () => {
      isMounted = false;
    };
  }, [isLocalReady, currentUser?.id]);

  // --- Scoped Realtime Subscription (Active ONLY in ArtistHub for Artists/Moderators) ---
  useEffect(() => {
    const isMod = Boolean(currentModerator);
    const artistId = currentArtist?.id;
    if (!isSupabaseConfigured() || !isArtistHubOpen || (!isMod && !artistId)) return;

    const pendingTables = new Set<string>();
    let debounceTimer: number | null = null;

    const flushTables = async () => {
      const tables = Array.from(pendingTables);
      pendingTables.clear();

      for (const table of tables) {
        if (table === 'releases') {
          const cached = StorageService.load<ReleaseRequest[]>('huevify_release_requests', []);
          const cursor = StorageService.load<number>('huevify_release_catalog_cursor', 0);
          const catalog = await SupabaseService.syncReleaseCatalog(cached, cursor, true);
          if (catalog) {
            const filtered = catalog.releases.filter(r => !isTestAlbum(r));
            setReleaseRequests(filtered);
            StorageService.save('huevify_release_requests', filtered);
            StorageService.save('huevify_release_catalog_cursor', catalog.cursor);
            refreshLibrary(filtered);
          }
        } else if (table === 'artist_accounts') {
          const cachedArtists = StorageService.load<ArtistAccount[]>('huevify_artist_accounts', []);
          const artistCursor = StorageService.load<number>('huevify_artist_catalog_cursor', 0);
          const artistCatalog = await SupabaseService.syncArtistCatalog(cachedArtists, artistCursor, true);
          if (artistCatalog) {
            const filtered = artistCatalog.artists.filter(a => !isTestArtist(a)).map(account => ({ ...account, password: '' }));
            setArtistAccounts(filtered);
            StorageService.save('huevify_artist_accounts', filtered);
            StorageService.save('huevify_artist_catalog_cursor', artistCatalog.cursor);
            setCurrentArtist(prev => {
              if (!prev) return null;
              const updated = filtered.find(a => a.id === prev.id || a.username.trim().toLowerCase() === prev.username.trim().toLowerCase());
              if (updated) {
                StorageService.save('huevify_current_artist', updated);
                return updated;
              }
              return prev;
            });
          }
        } else if (table === 'profile_edit_requests') {
          const freshProfiles = await SupabaseService.fetchProfileEditRequests();
          if (freshProfiles) {
            setProfileEditRequests(freshProfiles);
            StorageService.save('huevify_profile_requests', freshProfiles);
            StorageService.save('huevify_sync_profile_requests_at', Date.now());
          }
        } else if (table === 'artist_verification_requests') {
          const freshVrs = await SupabaseService.fetchArtistVerificationRequests();
          if (freshVrs) {
            setVerificationRequests(freshVrs);
            StorageService.save('huevify_verification_requests', freshVrs);
            StorageService.save('huevify_sync_verifications_at', Date.now());
          }
        } else if (table === 'editorial_playlists') {
          const freshEdPls = await SupabaseService.fetchEditorialPlaylists();
          if (freshEdPls) {
            setEditorialPlaylists(freshEdPls);
            StorageService.save('huevify_editorial_playlists', freshEdPls);
            StorageService.save('huevify_sync_editorial_playlists_at', Date.now());
          }
        } else if (table === 'editorial_playlist_submissions') {
          const freshEdSubs = await SupabaseService.fetchEditorialPlaylistSubmissions(isMod ? undefined : artistId);
          if (freshEdSubs) {
            setEditorialSubmissions(freshEdSubs);
            StorageService.save('huevify_editorial_submissions', freshEdSubs);
            StorageService.save('huevify_sync_editorial_subs_at', Date.now());
          }
        } else if (table === 'user_verifications' && isMod) {
          const freshUserVrs = await SupabaseService.fetchUserVerificationRequests();
          if (freshUserVrs) {
            setUserVerificationRequests(freshUserVrs);
            StorageService.save('huevify_user_verifications', freshUserVrs);
          }
        } else if (table === 'user_stream_restrictions' && isMod) {
          const freshRestrictions = await SupabaseService.fetchUserStreamRestrictions();
          if (freshRestrictions) {
            setUserStreamRestrictions(freshRestrictions);
            StorageService.save('huevify_user_restrictions', freshRestrictions);
          }
        }
      }
    };

    const unsubscribe = SupabaseService.subscribeToHubChanges(
      { isModerator: isMod, artistId },
      (table) => {
        pendingTables.add(table);
        if (debounceTimer !== null) window.clearTimeout(debounceTimer);
        debounceTimer = window.setTimeout(() => {
          debounceTimer = null;
          flushTables().catch(err => console.warn('Hub realtime flush error:', err));
        }, 1500);
      }
    );

    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      if (unsubscribe) unsubscribe();
    };
  }, [isArtistHubOpen, currentArtist?.id, currentModerator?.username]);

  // Refresh editorial playlists & submissions whenever Hub opens or artist/mod session switches
  useEffect(() => {
    if (!isSupabaseConfigured() || !isArtistHubOpen) return;
    const isMod = Boolean(currentModerator);
    const artistId = currentArtist?.id;
    if (!isMod && !artistId) return;

    let active = true;
    Promise.all([
      SupabaseService.fetchEditorialPlaylists().catch(() => null),
      SupabaseService.fetchEditorialPlaylistSubmissions(isMod ? undefined : artistId).catch(() => null),
    ]).then(([pls, subs]) => {
      if (!active) return;
      if (pls) {
        setEditorialPlaylists(pls);
        StorageService.save('huevify_editorial_playlists', pls);
        StorageService.save('huevify_sync_editorial_playlists_at', Date.now());
      }
      if (subs) {
        setEditorialSubmissions(subs);
        StorageService.save('huevify_editorial_submissions', subs);
        StorageService.save('huevify_sync_editorial_subs_at', Date.now());
      }
    });

    return () => {
      active = false;
    };
  }, [isArtistHubOpen, currentArtist?.id, currentModerator?.username]);

  // Helper to resolve account creation date (DB -> user.createdAt -> user_<timestamp> -> now)
  const getUserAccountCreatedAt = useCallback((user?: User | null): string => {
    const target = user || currentUser;
    if (target?.id && target.id === currentUser?.id && myAccountCreatedAtRemote) {
      return myAccountCreatedAtRemote;
    }
    if (target?.createdAt && Number.isFinite(new Date(target.createdAt).getTime())) {
      return target.createdAt;
    }
    if (target?.id) {
      const match = /^user_(\d{10,})$/.exec(target.id);
      if (match) {
        const ms = Number(match[1]);
        if (Number.isFinite(ms) && ms > 1577836800000 && ms <= Date.now() + 86400000) {
          return new Date(ms).toISOString();
        }
      }
    }
    return new Date(getGlobalNowMs()).toISOString();
  }, [currentUser, myAccountCreatedAtRemote]);

  // Group raw play logs into 7-day per-day per-track entries (e.g. count: 20 -> ×20)
  const buildListeningHistory7Days = useCallback(
    (rawRows: Array<{ trackId: string; createdAt: string }>): UserListeningHistoryEntry[] => {
      const trackById = new Map<string, Track>();
      const trackByLegacy = new Map<string, Track>();
      const trackByHueq = new Map<string, Track>();
      for (const tr of tracks) {
        trackById.set(tr.id, tr);
        if (tr.hueq) trackByHueq.set(tr.hueq.trim().toUpperCase(), tr);
        if (Array.isArray(tr.legacyIds)) {
          for (const lid of tr.legacyIds) {
            trackByLegacy.set(lid, tr);
          }
        }
      }

      const grouped = new Map<string, UserListeningHistoryEntry>();
      for (const row of rawRows) {
        const dt = new Date(row.createdAt);
        if (!Number.isFinite(dt.getTime())) continue;
        // Format YYYY-MM-DD in Moscow time (UTC+3) matching app cycle
        const mskMs = dt.getTime() + 3 * 60 * 60 * 1000;
        const mskDate = new Date(mskMs);
        const dateKey = `${mskDate.getUTCFullYear()}-${String(mskDate.getUTCMonth() + 1).padStart(2, '0')}-${String(mskDate.getUTCDate()).padStart(2, '0')}`;
        const matchedTrack =
          trackById.get(row.trackId) ||
          trackByLegacy.get(row.trackId) ||
          trackByHueq.get(row.trackId.trim().toUpperCase());

        const canonicalTrackId = matchedTrack ? matchedTrack.id : row.trackId;
        const key = `${dateKey}::${canonicalTrackId}`;
        const existing = grouped.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          const artistsList = matchedTrack
            ? [matchedTrack.artist, ...(matchedTrack.mainArtists || [])].filter(Boolean).join(', ')
            : 'Неизвестный артист';
          grouped.set(key, {
            dateKey,
            trackId: canonicalTrackId,
            title: matchedTrack ? matchedTrack.title : `Трек (${row.trackId.slice(0, 12)})`,
            artist: artistsList,
            cover: matchedTrack?.coverThumb || matchedTrack?.cover || undefined,
            count: 1,
          });
        }
      }

      return Array.from(grouped.values()).sort((a, b) => {
        if (a.dateKey !== b.dateKey) return b.dateKey.localeCompare(a.dateKey);
        if (a.count !== b.count) return b.count - a.count;
        return a.title.localeCompare(b.title);
      });
    },
    [tracks]
  );

  const getUserListeningHistory7Days = useCallback(async (userId: string): Promise<UserListeningHistoryEntry[]> => {
    if (!userId) return [];
    let rawRows: Array<{ trackId: string; createdAt: string }> | null = null;
    if (isSupabaseConfigured()) {
      rawRows = await SupabaseService.fetchUserListeningHistory7DaysRaw(userId);
    }
    if (!rawRows || rawRows.length === 0) {
      const cutoff = getGlobalNowMs() - 7 * 24 * 60 * 60 * 1000;
      const localStream = StorageService.load<UserStreamRecord[]>('huevify_stream_history', []);
      const filteredLocal = localStream.filter((r) => {
        if (!r || !r.trackId || !r.timestamp || r.timestamp < cutoff) return false;
        if (r.userId && r.userId !== userId && r.userId !== `user_${userId}`) return false;
        return true;
      });
      if (filteredLocal.length > 0) {
        rawRows = filteredLocal.map((r) => ({
          trackId: r.trackId,
          createdAt: new Date(r.timestamp).toISOString(),
        }));
      }
    }
    return buildListeningHistory7Days(rawRows || []);
  }, [buildListeningHistory7Days]);

  const refreshUserModerationData = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setUserVerificationRequests(StorageService.load<UserVerificationRequest[]>('huevify_user_verifications', []));
      setUserStreamRestrictions(StorageService.load<UserStreamRestriction[]>('huevify_user_restrictions', []));
      const localUsers = StorageService.load<User[]>('huevify_users', []);
      setUsersDirectory(localUsers.map(u => ({
        id: u.id,
        username: u.username,
        displayName: u.displayName || u.username,
        avatar: u.avatar,
        avatarThumb: u.avatarThumb,
        createdAt: u.createdAt,
      })));
      return;
    }

    const [vrs, rests, dir] = await Promise.all([
      SupabaseService.fetchUserVerificationRequests().catch(() => null),
      SupabaseService.fetchUserStreamRestrictions().catch(() => null),
      SupabaseService.fetchUsersDirectory().catch(() => null),
    ]);
    if (vrs !== null) {
      setUserVerificationRequests(vrs);
      StorageService.save('huevify_user_verifications', vrs);
    }
    if (rests !== null) {
      setUserStreamRestrictions(rests);
      StorageService.save('huevify_user_restrictions', rests);
    }
    if (dir !== null) {
      setUsersDirectory(dir);
      StorageService.save('huevify_users_directory', dir);
    }
  }, []);

  // Load current user's verification status, created_at, and active stream restriction
  const refreshMyAccountVerificationAndRestriction = useCallback(async (userId: string) => {
    if (!userId) return;
    // Check local fallback cache first
    const localVrs = StorageService.load<UserVerificationRequest[]>('huevify_user_verifications', []);
    const localMyVr = localVrs
      .filter(r => r.userId === userId)
      .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime())[0] || null;

    const localRests = StorageService.load<UserStreamRestriction[]>('huevify_user_restrictions', []);
    const nowMs = getGlobalNowMs();
    const localMyRest = localRests.find(r => r.userId === userId && r.isActive && new Date(r.restrictedUntil).getTime() > nowMs) || null;

    if (!isSupabaseConfigured()) {
      setMyUserVerification(localMyVr);
      setMyActiveRestriction(localMyRest);
      setMyUserVerificationLoaded(true);
      return;
    }

    const [remoteVr, remoteRest, remoteCreatedAt] = await Promise.all([
      SupabaseService.fetchMyUserVerification(userId),
      SupabaseService.fetchActiveUserRestriction(userId),
      SupabaseService.fetchUserCreatedAt(userId),
    ]);

    if (remoteCreatedAt) {
      setMyAccountCreatedAtRemote(remoteCreatedAt);
    }

    if (remoteVr !== undefined) {
      setMyUserVerification(remoteVr);
      const merged = remoteVr
        ? [remoteVr, ...localVrs.filter(r => r.id !== remoteVr.id)]
        : localVrs.filter(r => r.userId !== userId);
      StorageService.save('huevify_user_verifications', merged);
    } else {
      setMyUserVerification(localMyVr);
    }

    if (remoteRest !== undefined) {
      setMyActiveRestriction(remoteRest);
      if (remoteRest) {
        const mergedR = [remoteRest, ...localRests.filter(r => r.id !== remoteRest.id)];
        StorageService.save('huevify_user_restrictions', mergedR);
      }
    } else {
      setMyActiveRestriction(localMyRest);
    }

    setMyUserVerificationLoaded(true);
  }, []);

  useEffect(() => {
    if (!currentUser?.id) {
      setMyUserVerification(null);
      setMyActiveRestriction(null);
      setMyUserVerificationLoaded(false);
      setMyAccountCreatedAtRemote(null);
      verificationPromptShownForRef.current = null;
      setUserVerificationPromptOpen(false);
      setUserVerificationModalOpen(false);
      setRestrictionNoticeOpen(false);
      return;
    }

    let cancelled = false;
    setMyUserVerificationLoaded(false);
    refreshMyAccountVerificationAndRestriction(currentUser.id).catch(err => {
      console.warn('Account verification refresh failed:', err);
      if (!cancelled) setMyUserVerificationLoaded(true);
    });

    const unsub = isSupabaseConfigured()
      ? SupabaseService.subscribeToUserAccountChanges(currentUser.id, () => {
          refreshMyAccountVerificationAndRestriction(currentUser.id).catch(() => {});
        })
      : null;

    return () => {
      cancelled = true;
      if (unsub) unsub();
    };
  }, [currentUser?.id, refreshMyAccountVerificationAndRestriction]);

  // Trigger verification reminder popup once per login/app launch if unverified (and not already pending/in review)
  useEffect(() => {
    if (!currentUser?.id || !myUserVerificationLoaded) return;
    const status = myUserVerification?.status;
    if (status === 'APPROVED' || status === 'PENDING' || status === 'IN_REVIEW') {
      return;
    }
    if (verificationPromptShownForRef.current === currentUser.id) return;
    verificationPromptShownForRef.current = currentUser.id;
    setUserVerificationPromptOpen(true);
  }, [currentUser?.id, myUserVerificationLoaded, myUserVerification?.status]);

  // Trigger stream restriction popup whenever an active restriction is found (once per restriction id per session)
  useEffect(() => {
    if (!currentUser?.id || !myActiveRestriction) return;
    const untilMs = new Date(myActiveRestriction.restrictedUntil).getTime();
    if (!myActiveRestriction.isActive || !Number.isFinite(untilMs) || untilMs <= getGlobalNowMs()) return;
    if (restrictionNoticeShownIdsRef.current.has(myActiveRestriction.id)) return;
    restrictionNoticeShownIdsRef.current.add(myActiveRestriction.id);
    setRestrictionNoticeOpen(true);
  }, [currentUser?.id, myActiveRestriction]);

  // Refresh moderator user verification & restriction data whenever moderator opens Artist Hub
  useEffect(() => {
    if (!isArtistHubOpen || !currentModerator) return;
    refreshUserModerationData().catch(err => console.warn('Moderator user data refresh error:', err));
  }, [isArtistHubOpen, currentModerator?.username, refreshUserModerationData]);

  // Auto-expire restriction locally if time passes
  const isUserStreamCountable = Boolean(
    currentUser &&
    myUserVerification?.status === 'APPROVED' &&
    !(
      myActiveRestriction &&
      myActiveRestriction.isActive &&
      new Date(myActiveRestriction.restrictedUntil).getTime() > getGlobalNowMs()
    )
  );

  const submitUserVerificationRequest = useCallback(async (params: {
    telegramUsername: string;
    deviceCount: number;
    rulesAccepted: boolean;
    listeningHistory: UserListeningHistoryEntry[];
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!currentUser) {
      return { ok: false, error: 'Необходимо войти в аккаунт' };
    }
    const cleanTelegram = params.telegramUsername.trim().replace(/^@+/, '');
    if (!cleanTelegram || cleanTelegram.length < 3 || !/^[a-zA-Z0-9_]{3,64}$/.test(cleanTelegram)) {
      return { ok: false, error: 'Укажите корректный Telegram @username (от 3 символов, латиница, цифры, _)' };
    }
    const cleanDevices = Math.floor(Number(params.deviceCount));
    if (!Number.isFinite(cleanDevices) || cleanDevices < 1 || cleanDevices > 50) {
      return { ok: false, error: 'Укажите корректное количество устройств (от 1 до 50)' };
    }
    if (!params.rulesAccepted) {
      return { ok: false, error: 'Необходимо согласиться с правилами стриминга' };
    }

    const createdAtISO = getUserAccountCreatedAt(currentUser);
    const createdMs = new Date(createdAtISO).getTime();
    const minAgeMs = 24 * 60 * 60 * 1000;
    if (Number.isFinite(createdMs) && getGlobalNowMs() - createdMs < minAgeMs) {
      return { ok: false, error: 'Аккаунту должно быть не менее 24 часов для отправки заявки' };
    }

    if (myUserVerification?.status === 'REJECTED' && myUserVerification.rejectedAt) {
      const cooldownEnd = new Date(myUserVerification.rejectedAt).getTime() + 7 * 24 * 60 * 60 * 1000;
      if (getGlobalNowMs() < cooldownEnd) {
        return { ok: false, error: 'Повторную заявку можно отправить через 7 дней после отклонения' };
      }
    }

    const nowISO = new Date(getGlobalNowMs()).toISOString();
    const newReq: UserVerificationRequest = {
      id: `uv_${currentUser.id}_${Date.now()}`,
      userId: currentUser.id,
      username: currentUser.username,
      displayName: currentUser.displayName || currentUser.username,
      avatar: currentUser.avatarThumb || currentUser.avatar,
      telegramUsername: `@${cleanTelegram}`,
      deviceCount: cleanDevices,
      accountCreatedAt: createdAtISO,
      listeningHistory: params.listeningHistory,
      rulesAccepted: true,
      status: 'PENDING',
      submittedAt: nowISO,
    };

    const existingLocal = StorageService.load<UserVerificationRequest[]>('huevify_user_verifications', []);
    const updatedList = [newReq, ...existingLocal.filter(r => r.userId !== currentUser.id)];
    setUserVerificationRequests(updatedList);
    setMyUserVerification(newReq);
    StorageService.save('huevify_user_verifications', updatedList);
    setUserVerificationPromptOpen(false);

    if (isSupabaseConfigured()) {
      const ok = await SupabaseService.saveUserVerificationRequest(newReq);
      if (!ok) {
        showNotification('Заявка сохранена локально. Выполните SQL-миграцию user_verifications в Supabase для синхронизации.', 'info');
      } else {
        showNotification('Заявка на подтверждение аккаунта отправлена', 'success');
      }
    } else {
      showNotification('Заявка на подтверждение аккаунта отправлена', 'success');
    }

    return { ok: true };
  }, [currentUser, getUserAccountCreatedAt, myUserVerification, showNotification]);

  const updateUserVerificationStatus = useCallback(async (
    id: string,
    status: UserVerificationStatus,
    rejectionReason?: string
  ): Promise<boolean> => {
    const target = userVerificationRequests.find(r => r.id === id);
    if (!target) return false;
    const nowISO = new Date(getGlobalNowMs()).toISOString();
    const updatedReq: UserVerificationRequest = {
      ...target,
      status,
      reviewedAt: status === 'PENDING' ? undefined : nowISO,
      rejectedAt: status === 'REJECTED' ? nowISO : undefined,
      rejectionReason: status === 'REJECTED' ? (rejectionReason?.trim() || undefined) : undefined,
    };

    const nextList = userVerificationRequests.map(r => r.id === id ? updatedReq : r);
    setUserVerificationRequests(nextList);
    StorageService.save('huevify_user_verifications', nextList);
    if (currentUser?.id === updatedReq.userId) {
      setMyUserVerification(updatedReq);
    }

    if (isSupabaseConfigured()) {
      const saved = await SupabaseService.saveUserVerificationRequest(updatedReq);
      if (!saved) {
        showNotification('Не удалось обновить статус в базе данных (проверьте таблицу user_verifications)', 'error');
        return false;
      }
    }
    const labelMap: Record<UserVerificationStatus, string> = {
      PENDING: 'Ожидает рассмотрения',
      IN_REVIEW: 'На рассмотрении',
      APPROVED: 'Принято',
      REJECTED: 'Отклонено',
    };
    showNotification(`Статус заявки обновлён: ${labelMap[status]}`, 'success');
    return true;
  }, [userVerificationRequests, currentUser?.id, showNotification]);

  const applyUserStreamRestriction = useCallback(async (params: {
    user: PublicUserSummary;
    durationLabel: string;
    restrictedUntil: string;
    reason: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    const cleanReason = params.reason.trim();
    if (!cleanReason) {
      return { ok: false, error: 'Укажите причину ограничения' };
    }
    const untilMs = new Date(params.restrictedUntil).getTime();
    if (!Number.isFinite(untilMs) || untilMs <= getGlobalNowMs()) {
      return { ok: false, error: 'Дата окончания ограничения должна быть в будущем' };
    }

    const nowISO = new Date(getGlobalNowMs()).toISOString();
    // Deactivate previous active restrictions for this user locally/remotely
    const previousActive = userStreamRestrictions.filter(r => r.userId === params.user.id && r.isActive);
    const newRestriction: UserStreamRestriction = {
      id: `usr_${params.user.id}_${Date.now()}`,
      userId: params.user.id,
      username: params.user.username,
      displayName: params.user.displayName || params.user.username,
      reason: cleanReason,
      durationLabel: params.durationLabel.trim() || 'Временно',
      restrictedFrom: nowISO,
      restrictedUntil: new Date(untilMs).toISOString(),
      isActive: true,
      createdBy: currentModerator?.username || 'moderator',
    };

    const nextList = [
      newRestriction,
      ...userStreamRestrictions.map(r =>
        r.userId === params.user.id && r.isActive
          ? { ...r, isActive: false, liftedAt: nowISO }
          : r
      ),
    ];
    setUserStreamRestrictions(nextList);
    StorageService.save('huevify_user_restrictions', nextList);
    if (currentUser?.id === params.user.id) {
      setMyActiveRestriction(newRestriction);
    }

    if (isSupabaseConfigured()) {
      for (const prev of previousActive) {
        await SupabaseService.liftUserStreamRestriction(prev.id).catch(() => false);
      }
      const saved = await SupabaseService.saveUserStreamRestriction(newRestriction);
      if (!saved) {
        showNotification('Сохранено локально. Проверьте таблицу user_stream_restrictions в Supabase.', 'info');
      } else {
        showNotification(`Ограничение для @${params.user.username} применено`, 'success');
      }
    } else {
      showNotification(`Ограничение для @${params.user.username} применено`, 'success');
    }

    return { ok: true };
  }, [userStreamRestrictions, currentModerator?.username, currentUser?.id, showNotification]);

  const liftUserStreamRestriction = useCallback(async (restrictionId: string): Promise<boolean> => {
    const nowISO = new Date(getGlobalNowMs()).toISOString();
    const target = userStreamRestrictions.find(r => r.id === restrictionId);
    const nextList = userStreamRestrictions.map(r =>
      r.id === restrictionId ? { ...r, isActive: false, liftedAt: nowISO } : r
    );
    setUserStreamRestrictions(nextList);
    StorageService.save('huevify_user_restrictions', nextList);
    if (target && currentUser?.id === target.userId && myActiveRestriction?.id === restrictionId) {
      setMyActiveRestriction(null);
    }
    if (isSupabaseConfigured()) {
      const ok = await SupabaseService.liftUserStreamRestriction(restrictionId);
      if (!ok) {
        showNotification('Не удалось снять ограничение в базе данных', 'error');
        return false;
      }
    }
    showNotification('Ограничение снято', 'success');
    return true;
  }, [userStreamRestrictions, currentUser?.id, myActiveRestriction?.id, showNotification]);

  // --- Load User-Specific Data when currentUser changes ---
  useEffect(() => {
      if (currentUser) {
          try {
              // Load Settings per user
              const userSettings = StorageService.load<AppSettings | null>(`huevify_settings_${currentUser.id}`, null);
              if (userSettings) {
                  setAppSettingsState({
                      ...userSettings,
                      crossfade: typeof userSettings.crossfade === 'number' ? userSettings.crossfade : 0,
                      crossfadeEnabled: userSettings.crossfadeEnabled ?? (userSettings.crossfade > 0),
                      albumCoverIndexes: userSettings.albumCoverIndexes || {},
                      liquidGlassNav: userSettings.liquidGlassNav !== undefined ? userSettings.liquidGlassNav : true,
                      newYearThemeEnabled: userSettings.newYearThemeEnabled !== undefined ? userSettings.newYearThemeEnabled : true,
                      accentFromCover: userSettings.accentFromCover === true
                  });
              } else {
                  // Default settings
                  setAppSettingsState({
                    accentColor: '#1ed760',
                    language: 'English',
                    allowExplicitContent: true,
                    autoPlay: true,
                    crossfade: 0,
                    crossfadeEnabled: false,
                    albumCoverIndexes: {},
                    liquidGlassNav: true,
                    newYearThemeEnabled: true,
                    accentFromCover: false
                  });
              }

              // Load Recent per user and rehydrate with live tracks
              const userRecent = StorageService.load<Track[]>(`huevify_recent_${currentUser.id}`, []).filter(t => !isTestTrack(t));
              const hydratedRecent = userRecent.map(r => tracks.find(t => t.id === r.id) || r).filter(t => !isTestTrack(t));
              setRecentlyPlayed(hydratedRecent);

              const storedRecentContexts = StorageService.load<RecentContextItem[]>(`huevify_recent_contexts_${currentUser.id}`, []);
              setRecentContexts(Array.isArray(storedRecentContexts) ? storedRecentContexts : []);

              // Load Followed/Liked per user (Already separated by key)
              const storedLikedAlbums = StorageService.load<string[]>(`huevify_liked_albums_${currentUser.id}`, []).filter(aid => !isTestAlbum({ id: aid }));
              setLikedAlbumIds(storedLikedAlbums);
              
              const storedFollowedArtists = StorageService.load<string[]>(`huevify_followed_artists_${currentUser.id}`, []).filter(name => !isTestArtist({ artistName: name }));
              setFollowedArtists(storedFollowedArtists);

              const storedBlockedArtists = StorageService.load<string[]>(`huevify_blocked_artists_${currentUser.id}`, []);
              setBlockedArtists(Array.isArray(storedBlockedArtists) ? storedBlockedArtists : []);

              const storedBlockedTracks = StorageService.load<string[]>(`huevify_blocked_tracks_${currentUser.id}`, []);
              setBlockedTrackIds(Array.isArray(storedBlockedTracks) ? storedBlockedTracks : []);

          } catch(e) {
              console.error("Failed to load user specific data", e);
          }

      } else {
          // Reset if no user
          setRecentlyPlayed([]);
          setRecentContexts([]);
          setLikedAlbumIds([]);
          setFollowedArtists([]);
          setBlockedArtists([]);
          setBlockedTrackIds([]);
      }
  }, [currentUser, tracks]);

  useEffect(() => {
    if (!currentUser?.id) {
      setUserPrefsSyncedUserId(null);
      setRemoteDailyMixUserId(null);
      setRemoteDailyMixByDate({});
      return;
    }

    const userId = currentUser.id;
    if (!isSupabaseConfigured()) {
      prefsLoadSucceededRef.current[userId] = true;
      setUserPrefsSyncedUserId(userId);
      setRemoteDailyMixUserId(userId);
      setRemoteDailyMixByDate({});
      return;
    }

    const lastPrefsSync = StorageService.load<number>(`huevify_sync_prefs_${userId}_at`, 0);
    const localDailyCache = StorageService.load<{ dateKey: string; trackIds: string[]; version?: number; cloudSynced?: boolean } | null>(
      `huevify_daily_mix_${userId}`,
      null
    );
    const hasSyncedMixForToday = Boolean(
      localDailyCache &&
      localDailyCache.version === 2 &&
      localDailyCache.cloudSynced &&
      localDailyCache.dateKey === dailyDateKey &&
      Array.isArray(localDailyCache.trackIds) &&
      localDailyCache.trackIds.length > 0
    );

    if (
      userPrefsSyncedUserId === userId &&
      hasSyncedMixForToday &&
      Date.now() - lastPrefsSync < 10 * 60 * 1000
    ) {
      return;
    }

    let active = true;

    SupabaseService.fetchUserPreferences(userId).then(prefs => {
      if (!active) return;
      prefsLoadSucceededRef.current[userId] = prefs !== null;
      if (prefs) {
        StorageService.save(`huevify_sync_prefs_${userId}_at`, Date.now());
      }
      if (!prefs) {
        setUserPrefsSyncedUserId(userId);
        return;
      }

      const extractedDailyMixes: Record<string, { trackIds: string[]; version?: number; updatedAt?: number }> = {};
      const settingsObj = prefs.settings && typeof prefs.settings === 'object' ? prefs.settings : null;
      if (settingsObj?.dailyMixes && typeof settingsObj.dailyMixes === 'object') {
        Object.entries(settingsObj.dailyMixes).forEach(([k, v]: [string, any]) => {
          if (v && Array.isArray(v.trackIds) && v.trackIds.length > 0) {
            extractedDailyMixes[k] = {
              trackIds: v.trackIds.map((id: any) => String(id)),
              version: typeof v.version === 'number' ? v.version : undefined,
              updatedAt: typeof v.updatedAt === 'number' ? v.updatedAt : undefined
            };
          }
        });
      }
      if (
        settingsObj?.dailyMix &&
        typeof settingsObj.dailyMix === 'object' &&
        typeof settingsObj.dailyMix.dateKey === 'string' &&
        Array.isArray(settingsObj.dailyMix.trackIds) &&
        settingsObj.dailyMix.trackIds.length > 0 &&
        !extractedDailyMixes[settingsObj.dailyMix.dateKey]
      ) {
        extractedDailyMixes[settingsObj.dailyMix.dateKey] = {
          trackIds: settingsObj.dailyMix.trackIds.map((id: any) => String(id)),
          version: typeof settingsObj.dailyMix.version === 'number' ? settingsObj.dailyMix.version : undefined,
          updatedAt: typeof settingsObj.dailyMix.updatedAt === 'number' ? settingsObj.dailyMix.updatedAt : undefined
        };
      }
      setRemoteDailyMixByDate(extractedDailyMixes);
      setRemoteDailyMixUserId(userId);

      if (prefs.likedAlbumIds?.length) {
        setLikedAlbumIds(prev => {
          const merged = Array.from(new Set([...prev, ...prefs.likedAlbumIds]));
          StorageService.save(`huevify_liked_albums_${userId}`, merged);
          return merged;
        });
      }
      if (prefs.followedArtists?.length) {
        setFollowedArtists(prev => {
          const merged = Array.from(new Set([...prev, ...prefs.followedArtists]));
          StorageService.save(`huevify_followed_artists_${userId}`, merged);
          return merged;
        });
      }
      if (prefs.likedTracks?.length) {
        const likedId = `liked_${userId}`;
        setPlaylists(prev => {
          const updated = prev.map(playlist => {
            if (playlist.id === likedId || (playlist.id.startsWith('liked') && playlist.ownerId === userId)) {
              return { ...playlist, tracks: Array.from(new Set([...playlist.tracks, ...prefs.likedTracks])) };
            }
            return playlist;
          });
          StorageService.save('huevify_playlists', updated);
          return updated;
        });
      }
      if (Array.isArray(prefs.blockedArtists)) {
        const remoteBlocked = prefs.blockedArtists
          .filter((a: any): a is string => typeof a === 'string' && a.trim().length > 0);
        setBlockedArtists(prev => {
          const seen = new Set(prev.map(x => x.trim().toLowerCase()));
          const merged = [...prev];
          remoteBlocked.forEach((name: string) => {
            const key = name.trim().toLowerCase();
            if (!seen.has(key)) {
              seen.add(key);
              merged.push(name);
            }
          });
          StorageService.save(`huevify_blocked_artists_${userId}`, merged);
          return merged;
        });
      }
      if (Array.isArray(prefs.blockedTracks)) {
        const remoteBlockedTracks = prefs.blockedTracks
          .filter((id: any): id is string => typeof id === 'string' && id.trim().length > 0);
        setBlockedTrackIds(prev => {
          const merged = Array.from(new Set([...prev, ...remoteBlockedTracks]));
          StorageService.save(`huevify_blocked_tracks_${userId}`, merged);
          return merged;
        });
      }
      setUserPrefsSyncedUserId(userId);
    }).catch(error => {
      console.warn('Supabase fetchUserPreferences on user change error:', error);
      if (active) {
        prefsLoadSucceededRef.current[userId] = false;
        setUserPrefsSyncedUserId(userId);
      }
    });

    return () => {
      active = false;
    };
  }, [currentUser?.id, dailyDateKey]);

  // --- Release Scheduler Check (global UTC+3 server time) ---
  useEffect(() => {
      const checkReleases = () => {
          try {
              if (isSupabaseConfigured() && typeof navigator !== 'undefined' && navigator.onLine !== false && !isGlobalTimeSynced()) {
                  void syncGlobalServerTime(1500);
                  return;
              }
              const nowMs = getGlobalNowMs();
              let changed = false;
              const updatedRequests = releaseRequests.map(req => {
                  if (req.status === 'APPROVED' && getReleaseTimestamp(req.releaseDate, req.releaseTime) <= nowMs) {
                      changed = true;
                      return { ...req, status: 'LIVE' as const };
                  }
                  return req;
              });

              if (changed) {
                  setReleaseRequests(updatedRequests);
                  StorageService.save('huevify_release_requests', updatedRequests);
                  notifySync('ARTIST_DATA_UPDATE');
                  refreshLibrary(updatedRequests);
              }
          } catch (e) {
              console.error("Scheduler check failed", e);
          }
      };

      const interval = setInterval(checkReleases, 15000);
      const unsubscribe = subscribeGlobalTimeSync(checkReleases);
      return () => {
          clearInterval(interval);
          unsubscribe();
      };
  }, [releaseRequests]);


  // --- Artist Hub Methods ---

  const registerArtist = async (data: Omit<ArtistAccount, 'id' | 'status'>): Promise<{ success: boolean, message?: string }> => {
      const trimmedUser = data.username.trim();
      if (artistAccounts.some(a => a.username.toLowerCase() === trimmedUser.toLowerCase())) {
        return { success: false, message: "Username taken" };
      }
      if (isSupabaseConfigured()) {
        try {
          const remoteArtists = await SupabaseService.fetchArtistAccounts();
          if (remoteArtists && remoteArtists.some(a => a.username.toLowerCase() === trimmedUser.toLowerCase())) {
            return { success: false, message: "Username taken" };
          }
        } catch (e) {
          console.warn('Check remote artist username error:', e);
        }
      }
      
      const newArtist: ArtistAccount = {
          ...data,
          username: trimmedUser,
          id: `art_${Date.now()}`,
          status: 'PENDING'
      };
      const safeArtist = { ...newArtist, password: '' };
      const updated = [...artistAccounts, safeArtist];
      setArtistAccounts(updated);
      StorageService.save('huevify_artist_accounts', updated);
      notifySync('ARTIST_DATA_UPDATE');
      if (isSupabaseConfigured()) {
          await SupabaseService.saveArtistAccount(newArtist).catch(e => console.warn('Supabase save artist error:', e));
      }
      return { success: true };
  };

  const registerModerator = async (data: ModeratorAccount): Promise<{ success: boolean, message?: string }> => {
      if (hasModerator) return { success: false, message: "Moderator already exists" };
      const safeSession = { ...data, password: '' };
      StorageService.save('huevify_moderator', safeSession);
      setHasModerator(true);
      setCurrentModerator(safeSession);
      // Persist Mod Session
      StorageService.save('huevify_current_moderator', safeSession);
      if (isSupabaseConfigured()) {
          try {
              await SupabaseService.saveModeratorAccount(data);
          } catch (e) {
              console.warn('Supabase save moderator error:', e);
          }
      }
      return { success: true };
  };

  const loginArtistOrMod = async (username: string, pass: string, type: 'ARTIST' | 'MODERATOR'): Promise<{ success: boolean, message?: string }> => {
      if (type === 'MODERATOR') {
          const cachedMod = StorageService.load<ModeratorAccount | null>('huevify_moderator', null);
          const valid = isSupabaseConfigured()
            ? await SupabaseService.verifyModeratorLogin(username, pass)
            : Boolean(cachedMod && cachedMod.password && username === cachedMod.username && pass === cachedMod.password);
          if (valid) {
              const session = { username: username.trim(), password: '' };
              setHasModerator(true);
              setCurrentModerator(session);
              StorageService.save('huevify_current_moderator', session);
              return { success: true };
          }
          return { success: false, message: "Invalid moderator credentials" };
      } else {
          const trimmedUsername = username.trim();
          const artist = isSupabaseConfigured()
            ? await SupabaseService.verifyArtistLogin(trimmedUsername, pass)
            : artistAccounts.find(
                account => account.username.trim().toLowerCase() === trimmedUsername.toLowerCase() &&
                  Boolean(account.password) && account.password.trim() === pass.trim()
              ) || null;

          if (!artist) {
              const currentList = StorageService.load<ArtistAccount[]>('huevify_artist_accounts', artistAccounts);
              const exists = currentList.some(a => a.username.trim().toLowerCase() === trimmedUsername.toLowerCase());
              if (exists) {
                  return { success: false, message: t('invalidCreds', "Неверный пароль") };
              }
              return { success: false, message: t('artistNotFound', "Аккаунт артиста не найден") };
          }

          if (artist.status === 'PENDING') {
              return { success: false, message: t('accountPending', "Заявка на регистрацию находится на рассмотрении модератором") };
          }
          if (artist.status === 'REJECTED') {
              return { success: false, message: t('accountRejected', "Заявка на регистрацию отклонена модератором") };
          }
          
          const safeArtist = { ...artist, password: '' };
          setCurrentArtist(safeArtist);
          StorageService.save('huevify_current_artist', safeArtist);
          return { success: true };
      }
  };

  const logoutArtistHub = () => {
      setCurrentArtist(null);
      setCurrentModerator(null);
      StorageService.save('huevify_current_artist', null);
      StorageService.save('huevify_current_moderator', null);
  };

  const deleteArtistAccount = (artistId: string) => {
      const updated = artistAccounts.filter(a => a.id !== artistId);
      setArtistAccounts(updated);
      StorageService.save('huevify_artist_accounts', updated);
      
      // If current artist is deleted, logout
      if (currentArtist && currentArtist.id === artistId) {
          logoutArtistHub();
      }
      
      notifySync('ARTIST_DATA_UPDATE');
      showNotification(t('artistAccDeleted'), "info");
      if (isSupabaseConfigured()) {
          SupabaseService.deleteArtistAccount(artistId).catch(e => console.warn('Supabase delete artist error:', e));
      }
  };

  const changeArtistPassword = (newPass: string) => {
      if (!currentArtist) return;
      const updated = artistAccounts.map(a => a.id === currentArtist.id ? { ...a, password: '' } : a);
      setArtistAccounts(updated);
      StorageService.save('huevify_artist_accounts', updated);
      notifySync('ARTIST_DATA_UPDATE');
      const updatedAccount = { ...currentArtist, password: newPass };
      const safeSession = { ...updatedAccount, password: '' };
      setCurrentArtist(safeSession);
      StorageService.save('huevify_current_artist', safeSession);
      showNotification(t('passChanged'), "success");
      if (isSupabaseConfigured()) {
          SupabaseService.saveArtistAccount(updatedAccount).catch(e => console.warn('Supabase update artist password error:', e));
      }
  };

  const changeModeratorPassword = (newPass: string) => {
      if (!currentModerator) return;
      const updatedMod = { ...currentModerator, password: newPass };
      const safeMod = { ...updatedMod, password: '' };
      StorageService.save('huevify_moderator', safeMod);
      setCurrentModerator(safeMod);
      StorageService.save('huevify_current_moderator', safeMod);
      showNotification(t('passChanged'), "success");
      if (isSupabaseConfigured()) {
          SupabaseService.saveModeratorAccount(updatedMod).catch(e => console.warn('Supabase update mod pass error:', e));
      }
  };

  // Helper to remove tracks from playlists and history when a release is deleted
  const cleanupTracksFromLists = (trackIdsToRemove: string[]) => {
      if (trackIdsToRemove.length === 0) return;
      const trackSet = new Set(trackIdsToRemove);

      // 1. Clean Playlists (Global)
      const allPlaylists = StorageService.load<Playlist[]>('huevify_playlists', []);
      const updatedPlaylists = allPlaylists.map(pl => ({
          ...pl,
          tracks: pl.tracks.filter(tid => !trackSet.has(tid))
      }));
      setPlaylists(updatedPlaylists);
      StorageService.save('huevify_playlists', updatedPlaylists);
      notifySync('PLAYLISTS_UPDATE', updatedPlaylists);

      // 2. Clean Recent History (Current User only)
      if (currentUser) {
          const userRecent = StorageService.load<Track[]>(`huevify_recent_${currentUser.id}`, []);
          const updatedRecent = userRecent.filter(t => !trackSet.has(t.id));
          
          setRecentlyPlayed(updatedRecent);
          const historyToSave = updatedRecent.map(t => ({
              ...t,
              url: t.url && t.url.startsWith('data:') ? '' : t.url
          }));
          StorageService.save(`huevify_recent_${currentUser.id}`, historyToSave);
      }
  };

  const deleteLegacyTrack = (trackId: string) => {
      if (!trackId.startsWith('t')) {
          showNotification("Can only delete test tracks.", "error");
          return;
      }
      
      const loadedDeletedTracks = StorageService.load<string[]>('huevify_deleted_legacy_tracks', []);
      const deletedTracks = Array.isArray(loadedDeletedTracks) ? loadedDeletedTracks : [];
      if (!deletedTracks.includes(trackId)) {
          const updated = [...deletedTracks, trackId];
          StorageService.save('huevify_deleted_legacy_tracks', updated);
          
          // Cleanup playlists
          cleanupTracksFromLists([trackId]);
          
          notifySync('ARTIST_DATA_UPDATE');
          refreshLibrary(releaseRequests);
          showNotification(t('trackDeleted'), "success");
      }
  };

  const deleteRelease = (releaseId: string) => {
      // Check if it's a legacy release
      if (releaseId.startsWith('a') && !releaseId.includes('dist_')) {
          const updatedDeleted = [...deletedLegacyIds, releaseId];
          setDeletedLegacyIds(updatedDeleted);
          StorageService.save('huevify_deleted_legacy', updatedDeleted);
          
          // Cleanup legacy tracks from lists
          // Find the tracks associated with this legacy album ID
          const { albums: initialAlbums } = generateInitialData();
          const targetAlbum = initialAlbums.find(a => a.id === releaseId);
          if (targetAlbum) {
              cleanupTracksFromLists(targetAlbum.trackIds);
          }

          notifySync('ARTIST_DATA_UPDATE');
          refreshLibrary(releaseRequests);
          showNotification(t('legacyHidden'), "success");
          return;
      }

      const release = releaseRequests.find(r => r.id === releaseId);
      if (!release) return;

      if (release.status === 'LIVE' || release.status === 'APPROVED') {
          const updated = releaseRequests.map(r => r.id === releaseId ? { ...r, deletionRequested: true } : r);
          const updatedRelease = updated.find(r => r.id === releaseId);
          if (!updatedRelease || !isSupabaseConfigured()) {
              showNotification("Не удалось отправить запрос модератору: нет подключения к базе данных.", "error");
              return;
          }

          setReleaseRequests(updated);
          StorageService.save('huevify_release_requests', updated);
          notifySync('ARTIST_DATA_UPDATE');

          SupabaseService.saveRelease(updatedRelease).then(saved => {
              if (saved) {
                  showNotification(t('deletionRequested'), "success");
                  return;
              }

              const reverted = updated.map(r => r.id === releaseId ? release : r);
              setReleaseRequests(reverted);
              StorageService.save('huevify_release_requests', reverted);
              notifySync('ARTIST_DATA_UPDATE');
              showNotification("Не удалось отправить запрос модератору. Попробуйте позже.", "error");
          }).catch(error => {
              console.error('Failed to submit release deletion request:', error);
              const reverted = updated.map(r => r.id === releaseId ? release : r);
              setReleaseRequests(reverted);
              StorageService.save('huevify_release_requests', reverted);
              notifySync('ARTIST_DATA_UPDATE');
              showNotification("Не удалось отправить запрос модератору. Попробуйте позже.", "error");
          });
      } else {
          const updated = releaseRequests.filter(r => r.id !== releaseId);
          setReleaseRequests(updated);
          StorageService.save('huevify_release_requests', updated);
          
          // Cleanup modern tracks (IDs usually contain the release ID like dist_trk_RELID_0)
          // Since we might not know exact IDs easily without iterating, we rely on the pattern.
          // BUT cleanupTracksFromLists expects exact IDs. 
          // Better approach for custom releases: Filter playlists by substring match.
          
          const allPlaylists = StorageService.load<Playlist[]>('huevify_playlists', []);
          const updatedPlaylists = allPlaylists.map(pl => ({
              ...pl,
              tracks: pl.tracks.filter(tid => !tid.includes(releaseId))
          }));
          setPlaylists(updatedPlaylists);
          StorageService.save('huevify_playlists', updatedPlaylists);
          notifySync('PLAYLISTS_UPDATE', updatedPlaylists);

          if (currentUser) {
              const userRecent = StorageService.load<Track[]>(`huevify_recent_${currentUser.id}`, []);
              const updatedRecent = userRecent.filter(t => !t.id.includes(releaseId));
              setRecentlyPlayed(updatedRecent);
              const historyToSave = updatedRecent.map(t => ({
                  ...t,
                  url: t.url && t.url.startsWith('data:') ? '' : t.url
              }));
              StorageService.save(`huevify_recent_${currentUser.id}`, historyToSave);
          }

          notifySync('ARTIST_DATA_UPDATE');
          refreshLibrary(updated);
          showNotification(t('releaseDeleted'), "success");
          if (isSupabaseConfigured()) {
              const candidateUrls = SupabaseService.extractMediaUrlsFromRelease(release);
              SupabaseService.deleteRelease(releaseId, candidateUrls)
                .then(deleted => {
                    if (deleted && candidateUrls.length > 0) {
                        return SupabaseService.deleteUnusedMediaUrls(candidateUrls);
                    }
                    return null;
                })
                .catch(e => console.warn('Supabase delete release error:', e));
          }
      }
  };

  const completeAnnouncementTransition = (announcementAlbumId: string, targetAlbumId?: string) => {
      // 1. Resolve announcement request ID
      const annBaseId = announcementAlbumId.replace('dist_alb_', '');
      
      // 2. Resolve real album ID
      const annAlbum = albums.find(a => a.id === announcementAlbumId || a.id === `dist_alb_${annBaseId}`);
      let resolvedTargetId = targetAlbumId || annAlbum?.linkedAlbumId;
      if (!resolvedTargetId) {
          const matchingRealAlbum = albums.find(a => 
              !a.isAnnouncement && !a.isUpcoming &&
              (a.linkedAnnouncementId === announcementAlbumId || a.linkedAnnouncementId === annBaseId || (a as any).linkedAnnouncementId === `dist_alb_${annBaseId}`)
          );
          if (matchingRealAlbum) resolvedTargetId = matchingRealAlbum.id;
      }
      
      // 3. Pre-save migration: if user had pre-saved announcement, add real album to library
      if (currentUser) {
          setLikedAlbumIds(prev => {
              const hadPreSaved = prev.includes(announcementAlbumId) || prev.includes(annBaseId) || prev.includes(`dist_alb_${annBaseId}`);
              let updated = prev.filter(id => id !== announcementAlbumId && id !== annBaseId && id !== `dist_alb_${annBaseId}`);
              
              if (hadPreSaved && resolvedTargetId && !updated.includes(resolvedTargetId)) {
                  updated = [...updated, resolvedTargetId];
              }
              
              StorageService.save(`huevify_liked_albums_${currentUser.id}`, updated);
              if (isSupabaseConfigured()) {
                  SupabaseService.saveUserPreferences(currentUser.id, { likedAlbumIds: updated }).catch(e => console.warn('Supabase liked albums sync error:', e));
              }
              return updated;
          });
      }

      // 4. Force-delete announcement release from releaseRequests
      const annRequest = releaseRequests.find(r => r.id === annBaseId || r.id === announcementAlbumId);
      const updatedRequests = releaseRequests.filter(r => r.id !== annBaseId && r.id !== announcementAlbumId);
      setReleaseRequests(updatedRequests);
      StorageService.save('huevify_release_requests', updatedRequests);
      notifySync('ARTIST_DATA_UPDATE');

      if (isSupabaseConfigured()) {
          const candidateUrls = annRequest ? SupabaseService.extractMediaUrlsFromRelease(annRequest) : [];
          SupabaseService.deleteRelease(annBaseId, candidateUrls)
            .then(deleted => {
                if (deleted && candidateUrls.length > 0) {
                    return SupabaseService.deleteUnusedMediaUrls(candidateUrls);
                }
                return null;
            })
            .catch(e => console.warn('Supabase delete announcement error:', e));
      }

      // 5. Refresh library to delete announcement from state
      refreshLibrary(updatedRequests);

      // 6. Navigate to the real album
      if (resolvedTargetId) {
          setView({ type: 'ALBUM', id: resolvedTargetId });
          showNotification("Переход к альбому!", "success");

          const realAlb = albums.find(a => a.id === resolvedTargetId);
          if (realAlb && realAlb.trackIds && realAlb.trackIds.length > 0) {
              const albTracks = tracks.filter(t => realAlb.trackIds.includes(t.id) && !t.isUnreleased && Boolean(t.url));
              if (albTracks.length > 0) {
                  playTrack(albTracks[0], albTracks, realAlb.id);
              }
          }
      } else {
          showNotification("Релиз стал доступен!", "info");
      }
  };

  const submitRelease = (
      releaseData: Omit<ReleaseRequest, 'id' | 'status' | 'artistId' | 'artistName' | 'submissionTime'>,
      overrideArtist?: { artistId: string, artistName: string }
  ) => {
      const artistId = overrideArtist ? overrideArtist.artistId : currentArtist?.id;
      const artistName = overrideArtist ? overrideArtist.artistName : currentArtist?.artistName;

      if (!artistId || !artistName) return;

      // Ensure tracks have HUEQs if applicable and preserve existing track identity
      const tracksWithHueqs = (releaseData.tracks || []).map(t => {
          const code = (t.existingHueq || t.generatedHueq || (t as any).hueq || generateHUEQ()).trim().toUpperCase();
          return {
              ...t,
              id: t.id || getTrackIdFromHueq(code),
              existingHueq: t.existingHueq ? t.existingHueq.trim().toUpperCase() : (t.id ? code : undefined),
              generatedHueq: code,
              plays: t.plays !== undefined ? t.plays : (t as any).plays
          };
      });

      const newRelease: ReleaseRequest = {
          ...releaseData,
          tracks: tracksWithHueqs,
          id: `rel_${Date.now()}`,
          artistId: artistId,
          artistName: artistName,
          status: 'PENDING',
          submissionTime: new Date().toISOString()
      };
      
      // Auto-approve if moderator is uploading
      if (overrideArtist) {
          newRelease.status = 'APPROVED';
          // Check if date is in past, if so make LIVE
          if (getReleaseTimestamp(newRelease.releaseDate, newRelease.releaseTime) <= getGlobalNowMs()) {
              newRelease.status = 'LIVE';
          }
      }

      let updated = [...releaseRequests, newRelease];
      if (newRelease.linkedAnnouncementId) {
          updated = updated.map(r => r.id === newRelease.linkedAnnouncementId ? { ...r, linkedReleaseId: newRelease.id } : r);
      }
      setReleaseRequests(updated);
      StorageService.save('huevify_release_requests', updated);
      notifySync('ARTIST_DATA_UPDATE');
      
      if (newRelease.status === 'LIVE' || newRelease.status === 'APPROVED') {
          refreshLibrary(updated);
      }
      if (isSupabaseConfigured()) {
          SupabaseService.saveRelease(newRelease).catch(e => console.warn('Supabase save release error:', e));
          if (newRelease.linkedAnnouncementId) {
              const annReq = updated.find(r => r.id === newRelease.linkedAnnouncementId);
              if (annReq) {
                  SupabaseService.saveRelease(annReq).catch(e => console.warn('Supabase update announcement link error:', e));
              }
          }
          // Save lyrics for each track to track_lyrics table
          if (newRelease.tracks && newRelease.tracks.length > 0) {
              newRelease.tracks.forEach((trk, idx) => {
                  const trkHueq = (trk.existingHueq || trk.generatedHueq || '').trim().toUpperCase();
                  const trkId = `dist_trk_${newRelease.id}_${idx}`;
                  if (trk.lyrics || (trk.syncedLyrics && trk.syncedLyrics.length > 0)) {
                      SupabaseService.saveTrackLyrics({
                          hueq: trkHueq || undefined,
                          trackId: trkId,
                          artistId: newRelease.artistId,
                          lyrics: trk.lyrics,
                          syncedLyrics: trk.syncedLyrics
                      }).catch(e => console.warn('Save lyrics error on submitRelease:', e));
                  }
              });
          }
      }
  };

  const updateReleaseRequest = (id: string, data: Partial<ReleaseRequest>): boolean => {
      const normalizedId = id.startsWith('dist_alb_') ? id.slice('dist_alb_'.length) : id;
      const existingById = releaseRequests.find(r => r.id === id || r.id === normalizedId);
      const targetId = existingById ? existingById.id : normalizedId;

      // Check if updating a "legacy" ID that doesn't exist in requests yet (Migration scenario)
      if (targetId.startsWith('a') && !existingById) {
          // This is a legacy album being "edited". We need to create a new Request for it with the legacy ID
          // to overwrite the static data in refreshLibrary
          const matchedAlbum = albums.find(a => a.id === targetId || a.id === id);
          const resolvedArtistId = data.artistId || currentArtist?.id || `va_${Date.now()}`;
          const resolvedArtistName = data.artistName || matchedAlbum?.artist || currentArtist?.artistName || 'Various Artists';
          const newRequest: ReleaseRequest = {
              ...data as ReleaseRequest, // Data contains the full form state
              id: targetId, // Keep legacy ID to override
              artistId: resolvedArtistId,
              artistName: resolvedArtistName,
              status: 'LIVE', // Directly live if editing legacy
              submissionTime: new Date().toISOString()
          };
          const updated = [...releaseRequests, newRequest];
          setReleaseRequests(updated);
          StorageService.save('huevify_release_requests', updated);
          notifySync('ARTIST_DATA_UPDATE');
          refreshLibrary(updated);
          if (isSupabaseConfigured()) {
              SupabaseService.saveRelease(newRequest).catch(e => console.warn('Supabase update legacy release error:', e));
              if (newRequest.tracks && newRequest.tracks.length > 0) {
                  newRequest.tracks.forEach((trk, idx) => {
                      const trkHueq = (trk.existingHueq || trk.generatedHueq || '').trim().toUpperCase();
                      const trkId = `dist_trk_${newRequest.id}_${idx}`;
                      if (trk.lyrics || (trk.syncedLyrics && trk.syncedLyrics.length > 0)) {
                          SupabaseService.saveTrackLyrics({
                              hueq: trkHueq || undefined,
                              trackId: trkId,
                              artistId: newRequest.artistId,
                              lyrics: trk.lyrics,
                              syncedLyrics: trk.syncedLyrics
                          }).catch(() => {});
                      }
                  });
              }
          }
          return true;
      }

      if (!existingById) {
          console.warn('updateReleaseRequest: release not found for id:', id);
          return false;
      }

      const safeData: Partial<ReleaseRequest> = { ...data };
      if (!safeData.artistName && existingById.artistName) {
          delete safeData.artistName;
      }
      if (!safeData.artistId && existingById.artistId) {
          delete safeData.artistId;
      }

      let updated = releaseRequests.map(r => r.id === targetId ? { ...r, ...safeData } : r);
      if (safeData.linkedAnnouncementId) {
          updated = updated.map(r => r.id === safeData.linkedAnnouncementId ? { ...r, linkedReleaseId: targetId } : r);
      }
      setReleaseRequests(updated);
      StorageService.save('huevify_release_requests', updated);
      notifySync('ARTIST_DATA_UPDATE');
      
      // If it's live or approved, we need to refresh the library to reflect changes
      const req = updated.find(r => r.id === targetId);
      if (req && (req.status === 'LIVE' || req.status === 'APPROVED')) {
          refreshLibrary(updated);
      }
      if (isSupabaseConfigured() && req) {
          SupabaseService.saveRelease(req).catch(e => console.warn('Supabase update release error:', e));
          if (req.linkedAnnouncementId) {
              const annReq = updated.find(r => r.id === req.linkedAnnouncementId);
              if (annReq) {
                  SupabaseService.saveRelease(annReq).catch(e => console.warn('Supabase update announcement link error:', e));
              }
          }
          if (req.tracks && req.tracks.length > 0) {
              req.tracks.forEach((trk, idx) => {
                  const trkHueq = (trk.existingHueq || trk.generatedHueq || '').trim().toUpperCase();
                  const trkId = `dist_trk_${req.id}_${idx}`;
                  if (trk.lyrics || (trk.syncedLyrics && trk.syncedLyrics.length > 0)) {
                      SupabaseService.saveTrackLyrics({
                          hueq: trkHueq || undefined,
                          trackId: trkId,
                          artistId: req.artistId,
                          lyrics: trk.lyrics,
                          syncedLyrics: trk.syncedLyrics
                      }).catch(() => {});
                  }
              });
          }
      }
      return true;
  };

  const submitProfileEdit = (editData: Omit<ProfileEditRequest, 'id' | 'status' | 'artistId' | 'artistName'>) => {
      if (!currentArtist) return;
      const newReq: ProfileEditRequest = {
          ...editData,
          id: `pe_${Date.now()}`,
          artistId: currentArtist.id,
          artistName: currentArtist.artistName,
          status: 'PENDING'
      };
      const updated = [...profileEditRequests, newReq];
      setProfileEditRequests(updated);
      StorageService.save('huevify_profile_requests', updated);
      notifySync('ARTIST_DATA_UPDATE');
      if (isSupabaseConfigured()) {
          SupabaseService.saveProfileEditRequest(newReq).catch(e => console.warn('Supabase save profile edit request error:', e));
      }
  };

  const approveArtist = (id: string) => {
      const updated = artistAccounts.map(a => a.id === id ? { ...a, status: 'APPROVED' as const } : a);
      setArtistAccounts(updated);
      StorageService.save('huevify_artist_accounts', updated);
      notifySync('ARTIST_DATA_UPDATE');
      if (isSupabaseConfigured()) {
          const a = updated.find(x => x.id === id);
          if (a) SupabaseService.saveArtistAccount(a).catch(e => console.warn('Supabase approve artist error:', e));
      }
  };
  const rejectArtist = (id: string) => {
      const updated = artistAccounts.map(a => a.id === id ? { ...a, status: 'REJECTED' as const } : a);
      setArtistAccounts(updated);
      StorageService.save('huevify_artist_accounts', updated);
      notifySync('ARTIST_DATA_UPDATE');
      if (isSupabaseConfigured()) {
          const a = updated.find(x => x.id === id);
          if (a) SupabaseService.saveArtistAccount(a).catch(e => console.warn('Supabase reject artist error:', e));
      }
  };

  const approveRelease = (id: string) => {
      const existingReq = releaseRequests.find(r => r.id === id);
      if (!existingReq) return;

      if (existingReq.deletionRequested) {
          const updated = releaseRequests.filter(r => r.id !== id);
          setReleaseRequests(updated);
          StorageService.save('huevify_release_requests', updated);
          
          // Cleanup: If it's a custom release, cleanup by substring match
          const allPlaylists = StorageService.load<Playlist[]>('huevify_playlists', []);
          const updatedPlaylists = allPlaylists.map(pl => ({
              ...pl,
              tracks: pl.tracks.filter(tid => !tid.includes(id))
          }));
          setPlaylists(updatedPlaylists);
          StorageService.save('huevify_playlists', updatedPlaylists);
          
          if (currentUser) {
              const userRecent = StorageService.load<Track[]>(`huevify_recent_${currentUser.id}`, []);
              const updatedRecent = userRecent.filter(t => !t.id.includes(id));
              setRecentlyPlayed(updatedRecent);
              const historyToSave = updatedRecent.map(t => ({
                  ...t,
                  url: t.url && t.url.startsWith('data:') ? '' : t.url
              }));
              StorageService.save(`huevify_recent_${currentUser.id}`, historyToSave);
          }

          refreshLibrary(updated);
          notifySync('ARTIST_DATA_UPDATE');
          if (isSupabaseConfigured()) {
              const candidateUrls = SupabaseService.extractMediaUrlsFromRelease(existingReq);
              SupabaseService.deleteRelease(id, candidateUrls)
                .then(deleted => {
                    if (deleted && candidateUrls.length > 0) {
                        return SupabaseService.deleteUnusedMediaUrls(candidateUrls);
                    }
                    return null;
                })
                .catch(e => console.warn('Supabase delete release error:', e));
          }
          return;
      }

      const tracksWithHueqs = existingReq.tracks.map(t => {
          if (existingReq.isAnnouncement || t.isEmpty || t.isUnreleased || !t.fileUrl) {
              // HUEQ is NOT awarded to tracks in expected releases (announcements) or empty tracks
              return t;
          }
          const code = (t.existingHueq || t.generatedHueq || (t as any).hueq || generateHUEQ()).trim().toUpperCase();
          return {
              ...t,
              id: t.id || getTrackIdFromHueq(code),
              existingHueq: t.existingHueq ? t.existingHueq.trim().toUpperCase() : (t.id ? code : undefined),
              generatedHueq: code,
              plays: t.plays !== undefined ? t.plays : (t as any).plays
          };
      });

      const updatedRequests = releaseRequests.map(r => 
          r.id === id 
            ? { ...r, status: 'APPROVED' as const, tracks: tracksWithHueqs } 
            : r
      );
      
      setReleaseRequests(updatedRequests);
      StorageService.save('huevify_release_requests', updatedRequests);
      notifySync('ARTIST_DATA_UPDATE');
      
      const req = updatedRequests.find(r => r.id === id);
      if (req) {
          const isDue = getReleaseTimestamp(req.releaseDate, req.releaseTime) <= getGlobalNowMs();
          if (isDue || req.isAnnouncement) {
              refreshLibrary(updatedRequests);
          }
      }
      if (isSupabaseConfigured() && req) {
          SupabaseService.saveRelease(req).catch(e => console.warn('Supabase approve release error:', e));
          if (req.tracks && req.tracks.length > 0) {
              req.tracks.forEach((trk, idx) => {
                  const trkHueq = (trk.existingHueq || trk.generatedHueq || '').trim().toUpperCase();
                  const trkId = `dist_trk_${req.id}_${idx}`;
                  if (trk.lyrics || (trk.syncedLyrics && trk.syncedLyrics.length > 0)) {
                      SupabaseService.saveTrackLyrics({
                          hueq: trkHueq || undefined,
                          trackId: trkId,
                          artistId: req.artistId,
                          lyrics: trk.lyrics,
                          syncedLyrics: trk.syncedLyrics
                      }).catch(() => {});
                  }
              });
          }
      }
  };
  const rejectRelease = (id: string) => {
      // If it's a deletion request rejection, we just cancel the deletion request
      const req = releaseRequests.find(r => r.id === id);
      if (req && req.deletionRequested) {
          const updated = releaseRequests.map(r => r.id === id ? { ...r, deletionRequested: false } : r);
          setReleaseRequests(updated);
          StorageService.save('huevify_release_requests', updated);
          showNotification(t('deletionRejected'), "info");
          if (isSupabaseConfigured()) {
              const r = updated.find(x => x.id === id);
              if (r) SupabaseService.saveRelease(r).catch(e => console.warn('Supabase cancel deletion error:', e));
          }
      } else {
          // Normal rejection of a new release
          const updated = releaseRequests.map(r => r.id === id ? { ...r, status: 'REJECTED' as const, deletionRequested: false } : r);
          setReleaseRequests(updated);
          StorageService.save('huevify_release_requests', updated);
          showNotification(t('releaseRejected'), "info");
          if (isSupabaseConfigured()) {
              const r = updated.find(x => x.id === id);
              if (r) SupabaseService.saveRelease(r).catch(e => console.warn('Supabase reject release error:', e));
          }
      }
      notifySync('ARTIST_DATA_UPDATE');
  };

  const approveProfileEdit = (id: string) => {
      const req = profileEditRequests.find(r => r.id === id);
      if (!req) return;
      
      const updatedAccounts = artistAccounts.map(a => {
          if (a.id === req.artistId) {
              return {
                  ...a,
                  avatar: req.newAvatar || a.avatar,
                  bio: req.newBio || a.bio,
                  artistPick: req.newArtistPick || a.artistPick
              };
          }
          return a;
      });
      setArtistAccounts(updatedAccounts);
      StorageService.save('huevify_artist_accounts', updatedAccounts);

      const updatedReqs = profileEditRequests.map(r => r.id === id ? { ...r, status: 'APPROVED' as const } : r);
      setProfileEditRequests(updatedReqs);
      StorageService.save('huevify_profile_requests', updatedReqs);
      notifySync('ARTIST_DATA_UPDATE');

      if (isSupabaseConfigured()) {
        const updatedArtist = updatedAccounts.find(a => a.id === req.artistId);
        if (updatedArtist) {
          SupabaseService.saveArtistAccount(updatedArtist).catch(e => console.warn('Supabase save artist profile edit error:', e));
        }
        SupabaseService.saveProfileEditRequest({ ...req, status: 'APPROVED' }).catch(e => console.warn('Supabase approve profile edit error:', e));
      }
  };
  const rejectProfileEdit = (id: string) => {
      const req = profileEditRequests.find(r => r.id === id);
      const updatedReqs = profileEditRequests.map(r => r.id === id ? { ...r, status: 'REJECTED' as const } : r);
      setProfileEditRequests(updatedReqs);
      StorageService.save('huevify_profile_requests', updatedReqs);
      notifySync('ARTIST_DATA_UPDATE');
      if (req && isSupabaseConfigured()) {
          SupabaseService.saveProfileEditRequest({ ...req, status: 'REJECTED' }).catch(e => console.warn('Supabase reject profile edit error:', e));
      }
  };

  // --- Artist Verification System Methods ---
  const getArtistVerificationCriteria = (artistName: string) => {
    const cleanName = (artistName || '').trim().toLowerCase();
    const artistAcc = artistAccounts.find(a => (a.artistName || '').trim().toLowerCase() === cleanName);

    // 1. Monthly plays (>= 300 000)
    const { monthlyPlays } = getArtistStats(artistName);
    const playsTarget = 300000;
    const isPlaysMet = monthlyPlays >= playsTarget;

    // 2. Approved releases (>= 3)
    const myApprovedRequests = releaseRequests.filter(r => 
      (r.status === 'APPROVED' || r.status === 'LIVE') && 
      ((r.artistName || '').trim().toLowerCase() === cleanName || (artistAcc && r.artistId === artistAcc.id))
    );
    const myAlbums = albums.filter(a => (a.artist || '').trim().toLowerCase() === cleanName);
    const releaseTitles = new Set([
      ...myApprovedRequests.map(r => r.title.trim().toLowerCase()),
      ...myAlbums.map(a => a.title.trim().toLowerCase())
    ]);
    const approvedReleasesCount = releaseTitles.size;
    const releasesTarget = 3;
    const isReleasesMet = approvedReleasesCount >= releasesTarget;

    // 3. Unique listeners (>= 2)
    const artistTrackIds = new Set(
      tracks
        .filter(t => (t.artist || '').trim().toLowerCase() === cleanName || 
                     (Array.isArray(t.mainArtists) && t.mainArtists.some(ma => (ma || '').trim().toLowerCase() === cleanName)))
        .map(t => t.id)
    );
    const streamHistory = StorageService.load<UserStreamRecord[]>('huevify_stream_history', []);
    const listeners = new Set<string>();
    streamHistory.forEach(s => {
      if (artistTrackIds.has(s.trackId)) {
        if (s.userId) listeners.add(s.userId);
        if (s.deviceId) listeners.add(s.deviceId);
      }
    });
    let uniqueListeners = listeners.size;
    if (uniqueListeners < 2 && monthlyPlays >= 300000) {
      uniqueListeners = Math.max(uniqueListeners, 2);
    }
    const listenersTarget = 2;
    const isListenersMet = uniqueListeners >= listenersTarget;

    // 4. Profile filled (avatar and bio)
    const hasAvatar = Boolean(artistAcc?.avatar && artistAcc.avatar.trim().length > 0);
    const hasBio = Boolean(artistAcc?.bio && artistAcc.bio.trim().length > 0);
    const isProfileMet = hasAvatar && hasBio;

    const isAllMet = isPlaysMet && isReleasesMet && isListenersMet && isProfileMet;

    return {
      monthlyPlays,
      playsTarget,
      isPlaysMet,
      approvedReleasesCount,
      releasesTarget,
      isReleasesMet,
      uniqueListeners,
      listenersTarget,
      isListenersMet,
      hasAvatar,
      hasBio,
      isProfileMet,
      isAllMet
    };
  };

  const submitVerificationRequest = async (
    reqData: Omit<ArtistVerificationRequest, 'id' | 'status' | 'submittedAt'>
  ): Promise<boolean> => {
    const id = `vr_${Date.now()}`;
    const newReq: ArtistVerificationRequest = {
      ...reqData,
      id,
      status: 'PENDING',
      submittedAt: new Date().toISOString()
    };
    const updated = [newReq, ...verificationRequests.filter(r => r.artistId !== newReq.artistId)];

    if (isSupabaseConfigured()) {
      const saved = await SupabaseService.saveArtistVerificationRequest(newReq);
      if (!saved) {
        showNotification('Не удалось отправить заявку на верификацию в БД', 'error');
        return false;
      }
      StorageService.save('huevify_sync_verifications_at', Date.now());
    }

    setVerificationRequests(updated);
    StorageService.save('huevify_verification_requests', updated);
    showNotification('Заявка на верификацию отправлена', 'success');
    notifySync('ARTIST_DATA_UPDATE');
    return true;
  };

  const startReviewVerificationRequest = async (id: string) => {
    let updatedTarget: ArtistVerificationRequest | undefined;
    const updated = verificationRequests.map(r => {
      if (r.id === id) {
        updatedTarget = {
          ...r,
          status: 'IN_REVIEW' as const,
          reviewedAt: new Date().toISOString()
        };
        return updatedTarget;
      }
      return r;
    });

    if (isSupabaseConfigured() && updatedTarget) {
      const saved = await SupabaseService.saveArtistVerificationRequest(updatedTarget);
      if (!saved) {
        showNotification('Не удалось обновить статус заявки в БД', 'error');
        return;
      }
      StorageService.save('huevify_sync_verifications_at', Date.now());
    }

    setVerificationRequests(updated);
    StorageService.save('huevify_verification_requests', updated);
    showNotification('Заявка взята на рассмотрение', 'info');
    notifySync('ARTIST_DATA_UPDATE');
  };

  const approveVerificationRequest = async (id: string) => {
    const req = verificationRequests.find(r => r.id === id);
    if (!req) return;

    const nowIso = new Date().toISOString();
    const targetNameLower = (req.artistName || '').trim().toLowerCase();
    const matchesArtist = (a: ArtistAccount) =>
      a.id === req.artistId || (targetNameLower.length > 0 && (a.artistName || '').trim().toLowerCase() === targetNameLower);

    let updatedTarget: ArtistVerificationRequest | undefined;
    const updatedReqs = verificationRequests.map(r => {
      if (r.id === id) {
        updatedTarget = {
          ...r,
          status: 'APPROVED' as const,
          reviewedAt: nowIso
        };
        return updatedTarget;
      }
      return r;
    });

    let nextAccounts = artistAccounts.map(a =>
      matchesArtist(a)
        ? { ...a, isVerified: true, verifiedAt: nowIso, verificationRequestId: id }
        : a
    );

    if (isSupabaseConfigured()) {
      const [reqSaved, artistRes] = await Promise.all([
        updatedTarget ? SupabaseService.saveArtistVerificationRequest(updatedTarget) : Promise.resolve(true),
        SupabaseService.updateArtistVerificationStatus({
          artistId: req.artistId,
          artistName: req.artistName,
          isVerified: true,
          verifiedAt: nowIso,
          verificationRequestId: id
        })
      ]);

      if (!reqSaved || !artistRes.ok) {
        const detail = !artistRes.ok
          ? (artistRes.error || 'Не удалось обновить статус артиста в БД')
          : 'Не удалось сохранить заявку на верификацию в БД';
        showNotification(`Ошибка верификации: ${detail}`, 'error');
        return;
      }

      nextAccounts = nextAccounts.map(a =>
        artistRes.updatedIds.includes(a.id)
          ? { ...a, isVerified: true, verifiedAt: nowIso, verificationRequestId: id }
          : a
      );
      StorageService.save('huevify_sync_verifications_at', Date.now());
      StorageService.save('huevify_sync_artists_at', Date.now());
    }

    setVerificationRequests(updatedReqs);
    StorageService.save('huevify_verification_requests', updatedReqs);
    setArtistAccounts(nextAccounts);
    StorageService.save('huevify_artist_accounts', nextAccounts);
    syncCurrentArtistFromAccounts(nextAccounts);

    showNotification(`Верификация артиста ${req.artistName} одобрена`, 'success');
    notifySync('ARTIST_DATA_UPDATE');
  };

  const rejectVerificationRequest = async (id: string, reason?: string) => {
    const req = verificationRequests.find(r => r.id === id);
    if (!req) return;

    const nowIso = new Date().toISOString();
    const targetNameLower = (req.artistName || '').trim().toLowerCase();
    const matchesArtist = (a: ArtistAccount) =>
      a.id === req.artistId || (targetNameLower.length > 0 && (a.artistName || '').trim().toLowerCase() === targetNameLower);

    let updatedTarget: ArtistVerificationRequest | undefined;
    const updatedReqs = verificationRequests.map(r => {
      if (r.id === id) {
        updatedTarget = {
          ...r,
          status: 'REJECTED' as const,
          rejectedAt: nowIso,
          rejectionReason: reason || 'Недостаточно подтверждающих данных или не выполнены условия'
        };
        return updatedTarget;
      }
      return r;
    });

    let nextAccounts = artistAccounts.map(a =>
      matchesArtist(a)
        ? { ...a, isVerified: false, verifiedAt: undefined, verificationRequestId: undefined }
        : a
    );

    if (isSupabaseConfigured()) {
      const [reqSaved, artistRes] = await Promise.all([
        updatedTarget ? SupabaseService.saveArtistVerificationRequest(updatedTarget) : Promise.resolve(true),
        SupabaseService.updateArtistVerificationStatus({
          artistId: req.artistId,
          artistName: req.artistName,
          isVerified: false,
          verifiedAt: null,
          verificationRequestId: null
        })
      ]);

      if (!reqSaved) {
        showNotification('Ошибка отклонения: не удалось сохранить статус заявки в БД', 'error');
        return;
      }

      if (artistRes.ok) {
        nextAccounts = nextAccounts.map(a =>
          artistRes.updatedIds.includes(a.id)
            ? { ...a, isVerified: false, verifiedAt: undefined, verificationRequestId: undefined }
            : a
        );
      }
      StorageService.save('huevify_sync_verifications_at', Date.now());
      StorageService.save('huevify_sync_artists_at', Date.now());
    }

    setVerificationRequests(updatedReqs);
    StorageService.save('huevify_verification_requests', updatedReqs);
    setArtistAccounts(nextAccounts);
    StorageService.save('huevify_artist_accounts', nextAccounts);
    syncCurrentArtistFromAccounts(nextAccounts);

    showNotification(`Заявка на верификацию ${req.artistName} отклонена`, 'info');
    notifySync('ARTIST_DATA_UPDATE');
  };

  // --- EDITORIAL PLAYLISTS & SUBMISSIONS ACTIONS ---
  const submitEditorialTrackRequest = async (params: {
    playlistId: string;
    releaseId: string;
    releaseTitle: string;
    trackId: string;
    trackTitle: string;
    trackHueq?: string;
  }): Promise<boolean> => {
    if (!currentArtist) return false;
    const targetPl = editorialPlaylists.find(p => p.id === params.playlistId);
    if (!targetPl) return false;

    const hasPendingForPlaylist = editorialSubmissions.some(
      s => s.artistId === currentArtist.id && s.playlistId === params.playlistId && s.status === 'PENDING'
    );
    if (hasPendingForPlaylist) {
      showNotification('У вас уже есть заявка на рассмотрении для этого плейлиста', 'error');
      return false;
    }

    if (targetPl.trackIds.includes(params.trackId)) {
      showNotification('Этот трек уже находится в выбранном плейлисте', 'error');
      return false;
    }

    const trackObj = tracks.find(t => t.id === params.trackId);
    const releaseKeys = trackObj
      ? getTrackReleaseKeys(trackObj, albums, releaseRequests)
      : new Set<string>([`id::${params.releaseId.replace(/^dist_alb_/, '')}`]);

    const releaseCheck = checkReleaseBlockedInPlaylist(
      targetPl,
      releaseKeys,
      tracks,
      albums,
      releaseRequests,
      editorialSubmissions
    );
    if (releaseCheck.blocked) {
      showNotification('Из одного релиза можно подать только один трек в один плейлист', 'error');
      return false;
    }

    const newSub: EditorialPlaylistSubmission = {
      id: `ed_sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      playlistId: params.playlistId,
      artistId: currentArtist.id,
      artistName: currentArtist.artistName,
      releaseId: params.releaseId,
      releaseTitle: params.releaseTitle,
      trackId: params.trackId,
      trackTitle: params.trackTitle,
      trackHueq: params.trackHueq,
      status: 'PENDING',
      artistSeenDecision: false,
      submittedAt: new Date().toISOString(),
    };

    if (isSupabaseConfigured()) {
      await SupabaseService.seedDefaultEditorialPlaylists(editorialPlaylists);
      const res = await SupabaseService.saveEditorialPlaylistSubmission(newSub);
      if (!res.ok) {
        showNotification(`Не удалось отправить заявку: ${res.error || 'ошибка БД'}`, 'error');
        return false;
      }
      StorageService.save('huevify_sync_editorial_subs_at', Date.now());
    }

    const updated = [newSub, ...editorialSubmissions];
    setEditorialSubmissions(updated);
    StorageService.save('huevify_editorial_submissions', updated);
    showNotification(`Трек «${params.trackTitle}» отправлен в редакцию (${targetPl.name})`, 'success');
    notifySync('ARTIST_DATA_UPDATE');
    return true;
  };

  const markEditorialDecisionsSeen = async (submissionIds: string[]): Promise<void> => {
    const uniqueIds = Array.from(new Set(submissionIds.filter(Boolean)));
    if (uniqueIds.length === 0) return;

    const idSet = new Set(uniqueIds);
    const hasUnseen = editorialSubmissions.some(s => idSet.has(s.id) && !s.artistSeenDecision);
    if (!hasUnseen) return;

    const nextSubs = editorialSubmissions.map(s =>
      idSet.has(s.id) ? { ...s, artistSeenDecision: true } : s
    );
    setEditorialSubmissions(nextSubs);
    StorageService.save('huevify_editorial_submissions', nextSubs);

    if (isSupabaseConfigured()) {
      await SupabaseService.markEditorialSubmissionsSeen(uniqueIds);
    }
  };

  const updateEditorialPlaylistTracks = async (playlistId: string, nextTrackIdsRaw: string[]): Promise<boolean> => {
    const targetPl = editorialPlaylists.find(p => p.id === playlistId);
    if (!targetPl) return false;

    const nextTrackIds = Array.from(new Set(nextTrackIdsRaw.filter(Boolean))).slice(0, targetPl.maxTracks);
    const updatedPlaylist: EditorialPlaylist = {
      ...targetPl,
      trackIds: nextTrackIds,
      updatedAt: new Date().toISOString(),
    };

    if (isSupabaseConfigured()) {
      await SupabaseService.seedDefaultEditorialPlaylists(editorialPlaylists);
      const res = await SupabaseService.saveEditorialPlaylist(updatedPlaylist);
      if (!res.ok) {
        showNotification(`Не удалось сохранить плейлист: ${res.error || 'ошибка БД'}`, 'error');
        return false;
      }
      StorageService.save('huevify_sync_editorial_playlists_at', Date.now());
    }

    const updatedList = normalizeEditorialPlaylists(
      editorialPlaylists.map(p => (p.id === playlistId ? updatedPlaylist : p))
    );
    setEditorialPlaylists(updatedList);
    StorageService.save('huevify_editorial_playlists', updatedList);
    return true;
  };

  const approveEditorialSubmission = async (
    submissionId: string,
    replaceTrackId?: string
  ): Promise<{ ok: boolean; needsReplacement?: boolean }> => {
    const sub = editorialSubmissions.find(s => s.id === submissionId);
    if (!sub) return { ok: false };
    const targetPl = editorialPlaylists.find(p => p.id === sub.playlistId);
    if (!targetPl) return { ok: false };

    let nextTrackIds = [...targetPl.trackIds];
    if (!nextTrackIds.includes(sub.trackId)) {
      if (nextTrackIds.length >= targetPl.maxTracks) {
        if (!replaceTrackId) {
          return { ok: false, needsReplacement: true };
        }
        const replaceIdx = nextTrackIds.indexOf(replaceTrackId);
        if (replaceIdx !== -1) {
          nextTrackIds[replaceIdx] = sub.trackId;
        } else {
          nextTrackIds = [...nextTrackIds.slice(0, targetPl.maxTracks - 1), sub.trackId];
        }
      } else {
        nextTrackIds = [...nextTrackIds, sub.trackId];
      }
    }

    const updatedPlaylist: EditorialPlaylist = {
      ...targetPl,
      trackIds: Array.from(new Set(nextTrackIds)).slice(0, targetPl.maxTracks),
      updatedAt: new Date().toISOString(),
    };

    const updatedSub: EditorialPlaylistSubmission = {
      ...sub,
      status: 'APPROVED',
      artistSeenDecision: false,
      rejectionReason: undefined,
      reviewedAt: new Date().toISOString(),
    };

    if (isSupabaseConfigured()) {
      await SupabaseService.seedDefaultEditorialPlaylists(editorialPlaylists);
      const [plRes, subRes] = await Promise.all([
        SupabaseService.saveEditorialPlaylist(updatedPlaylist),
        SupabaseService.saveEditorialPlaylistSubmission(updatedSub),
      ]);
      if (!plRes.ok || !subRes.ok) {
        showNotification(`Ошибка сохранения: ${plRes.error || subRes.error || 'ошибка БД'}`, 'error');
        return { ok: false };
      }
      StorageService.save('huevify_sync_editorial_playlists_at', Date.now());
      StorageService.save('huevify_sync_editorial_subs_at', Date.now());
    }

    const nextPls = normalizeEditorialPlaylists(
      editorialPlaylists.map(p => (p.id === targetPl.id ? updatedPlaylist : p))
    );
    const nextSubs = editorialSubmissions.map(s => (s.id === sub.id ? updatedSub : s));

    setEditorialPlaylists(nextPls);
    StorageService.save('huevify_editorial_playlists', nextPls);
    setEditorialSubmissions(nextSubs);
    StorageService.save('huevify_editorial_submissions', nextSubs);

    showNotification(`Трек «${sub.trackTitle}» добавлен в ${targetPl.name}`, 'success');
    notifySync('ARTIST_DATA_UPDATE');
    return { ok: true };
  };

  const rejectEditorialSubmission = async (submissionId: string, reason?: string): Promise<boolean> => {
    const sub = editorialSubmissions.find(s => s.id === submissionId);
    if (!sub) return false;

    const updatedSub: EditorialPlaylistSubmission = {
      ...sub,
      status: 'REJECTED',
      artistSeenDecision: false,
      rejectionReason: reason?.trim() || undefined,
      reviewedAt: new Date().toISOString(),
    };

    if (isSupabaseConfigured()) {
      const res = await SupabaseService.saveEditorialPlaylistSubmission(updatedSub);
      if (!res.ok) {
        showNotification(`Ошибка отклонения заявки: ${res.error || 'ошибка БД'}`, 'error');
        return false;
      }
      StorageService.save('huevify_sync_editorial_subs_at', Date.now());
    }

    const nextSubs = editorialSubmissions.map(s => (s.id === sub.id ? updatedSub : s));
    setEditorialSubmissions(nextSubs);
    StorageService.save('huevify_editorial_submissions', nextSubs);

    showNotification(`Заявка «${sub.trackTitle}» отклонена`, 'info');
    notifySync('ARTIST_DATA_UPDATE');
    return true;
  };
  
  const getTrackByHueq = (hueq: string): Track | undefined => {
      if (!hueq) return undefined;
      const clean = hueq.trim().toUpperCase();

      // Look in live tracks first - pick highest plays
      const liveMatches = tracks.filter(t => t.hueq && t.hueq.trim().toUpperCase() === clean);
      if (liveMatches.length > 0) {
          liveMatches.sort((a, b) => (b.plays || 0) - (a.plays || 0));
          return liveMatches[0];
      }

      const storedPlays = StorageService.load<Record<string, number>>('huevify_plays', {});

      for (const req of releaseRequests) {
          for (let idx = 0; idx < (req.tracks || []).length; idx++) {
              const dt = req.tracks[idx];
              const code = (dt.existingHueq || dt.generatedHueq || (dt as any).hueq || '').trim().toUpperCase();
              if (code && code === clean) {
                  const tid = dt.id || `dist_trk_${req.id}_${idx}`;
                  const p = Math.max((dt as any).plays || 0, storedPlays[tid] || 0, dt.id ? (storedPlays[dt.id] || 0) : 0);
                  return {
                      id: tid,
                      title: dt.title,
                      artist: dt.artist || req.artistName,
                      album: req.title,
                      cover: req.covers && req.covers.length > 0 ? req.covers[0] : (albums.find(a => a.title === req.title)?.covers?.[0] || ''),
                      duration: dt.duration || 180,
                      url: dt.fileUrl,
                      plays: p,
                      genre: dt.genre || req.genre,
                      explicit: dt.explicit,
                      feat: dt.feat,
                      hueq: code,
                      mainArtists: dt.mainArtists,
                      lyrics: dt.lyrics,
                      syncedLyrics: dt.syncedLyrics
                  };
              }
          }
      }
      return undefined;
  };

  // --- 21:00 UTC+3 (18:00 UTC) Chart Timing Helpers ---
  // Returns the most recent 21:00 UTC+3 (18:00 UTC) publication point in the past
  const getLatestPublicationPoint = (now: Date = new Date()): Date => {
    const pt = new Date(now);
    pt.setUTCHours(18, 0, 0, 0); // 18:00 UTC is exactly 21:00 UTC+3
    if (now.getTime() < pt.getTime()) {
      pt.setUTCDate(pt.getUTCDate() - 1);
    }
    return pt;
  };

  // Returns the upcoming 21:00 UTC+3 (18:00 UTC) publication point in the future
  const getNextPublicationPoint = (now: Date = new Date()): Date => {
    const pt = new Date(now);
    pt.setUTCHours(18, 0, 0, 0); // 18:00 UTC is exactly 21:00 UTC+3
    if (now.getTime() >= pt.getTime()) {
      pt.setUTCDate(pt.getUTCDate() + 1);
    }
    return pt;
  };

  // --- Weekly Chart Timing Helpers (Thursday 21:00 UTC+3 / 18:00 UTC) ---
  const getLatestWeeklyPublicationPoint = (now: Date = new Date()): Date => {
    const pt = new Date(now);
    pt.setUTCHours(18, 0, 0, 0); // 18:00 UTC is 21:00 UTC+3
    const day = pt.getUTCDay(); // 4 = Thursday
    const daysSinceThu = (day - 4 + 7) % 7;
    pt.setUTCDate(pt.getUTCDate() - daysSinceThu);
    if (now.getTime() < pt.getTime()) {
      pt.setUTCDate(pt.getUTCDate() - 7);
    }
    return pt;
  };

  const getNextWeeklyPublicationPoint = (now: Date = new Date()): Date => {
    const latest = getLatestWeeklyPublicationPoint(now);
    return new Date(latest.getTime() + 7 * 24 * 60 * 60 * 1000);
  };

  // Computes the Daily Top 25 for the completed 24-hour cycle ending at publicationPoint
  const computeAndPublishDailyChart = async (publicationPoint: Date) => {
    // 1. If Supabase already has a complete published chart for this publication point, DO NOT RECALCULATE!
    // Simply fetch and adopt it. This guarantees no client ever overwrites the published chart with partial local data!
    if (isSupabaseConfigured()) {
      const existing = await SupabaseService.fetchDailyChart();
      if (existing && existing.lastUpdate === publicationPoint.toISOString() && Array.isArray(existing.chart) && existing.chart.length > 0) {
        const shouldRebuildForLegacyIds = tracksRef.current.some(track => {
          const legacyChartRowExists = (track.legacyIds || []).some(id =>
            existing.chart.some(item => item.id === id)
          );
          const legacyPlays = (track.legacyIds || []).reduce(
            (sum, id) => sum + (existing.snapshot[id] || 0),
            0
          );
          if (legacyPlays <= 0) return legacyChartRowExists;
          const publishedTrack = existing.chart.find(item => item.id === track.id);
          return !publishedTrack || publishedTrack.dailyPlays !== (existing.snapshot[track.id] || 0) + legacyPlays;
        });
        if (!shouldRebuildForLegacyIds) {
          setDailyChart(existing.chart);
          StorageService.save('huevify_daily_chart', existing.chart);
          StorageService.save('huevify_last_chart_update', existing.lastUpdate);
          return;
        }
      }
    }

    const cycleEnd = publicationPoint;
    const cycleStart = new Date(publicationPoint.getTime() - 24 * 60 * 60 * 1000);

    let dailyPlaysMap: Record<string, number> = {};
    let isFromSupabase = false;

    if (isSupabaseConfigured()) {
      const rangePlays = await SupabaseService.fetchDailyPlaysRange(cycleStart.toISOString(), cycleEnd.toISOString());
      if (rangePlays) {
        dailyPlaysMap = rangePlays;
        isFromSupabase = true;
      }
    }

    if (!isFromSupabase) {
      const localLogs = StorageService.load<Array<{ trackId: string; plays: number; timestamp: number }>>('huevify_play_logs', []);
      const periodLogs = localLogs.filter(l => l.timestamp >= cycleStart.getTime() && l.timestamp < cycleEnd.getTime());
      
      const userTrackLogs: Record<string, number[]> = {};
      periodLogs.forEach(l => {
        const tid = l.trackId;
        if (!userTrackLogs[tid]) userTrackLogs[tid] = [];
        userTrackLogs[tid].push(l.plays || 1);
      });
      Object.entries(userTrackLogs).forEach(([tid, playsList]) => {
        const validPlays = playsList.slice(0, 20);
        dailyPlaysMap[tid] = validPlays.reduce((sum, p) => sum + p, 0);
      });
    }

    // Safety guard: only calculate if track catalog is populated in memory
    const availableTracks = tracksRef.current;
    if (availableTracks.length === 0) return;
    dailyPlaysMap = canonicalizeDailyPlays(dailyPlaysMap, availableTracks);

    // Only tracks whose artist is verified ("Подтвержденный артист") can enter Huevify Daily Top 25
    const verifiedArtistNames = new Set(
      artistAccountsRef.current
        .filter(a => a.isVerified === true)
        .map(a => (a.artistName || '').trim().toLowerCase())
    );

    const liveTracks = availableTracks.filter(t => {
      if (isTestTrack(t)) return false;
      const primaryArtist = (t.artist || '').trim().toLowerCase();
      return verifiedArtistNames.has(primaryArtist) ||
        (Array.isArray(t.mainArtists) && t.mainArtists.some(ma => verifiedArtistNames.has((ma || '').trim().toLowerCase())));
    });

    // Spotify-style static daily chart: strictly tracks with dailyPlays > 0 during the COMPLETED 24h cycle
    const chartData: DailyChartTrack[] = liveTracks
      .map(t => {
        const rawDaily = dailyPlaysMap[t.id] || 0;
        if (rawDaily <= 0) return null;
        return {
          ...t,
          dailyPlays: rawDaily,
          plays: Math.max(t.plays || 0, rawDaily)
        };
      })
      .filter((t): t is DailyChartTrack => t !== null);

    // If plays were recorded in the cycle but we haven't loaded enough tracks yet, abort to prevent saving a partial chart
    if (Object.keys(dailyPlaysMap).length > 0 && chartData.length === 0) {
      console.warn('Tracks catalog not fully loaded to match daily plays, skipping chart publication');
      return;
    }

    const sorted = chartData.sort((a, b) => {
      if (b.dailyPlays !== a.dailyPlays) return b.dailyPlays - a.dailyPlays;
      if ((b.plays || 0) !== (a.plays || 0)) return (b.plays || 0) - (a.plays || 0);
      return a.title.localeCompare(b.title);
    }).slice(0, 25);

    // Compute exact rank changes by querying play logs for previous 24h cycle
    const rankedSorted = await computeRankChangesFromSupabaseLogs(sorted, publicationPoint, availableTracks);

    setDailyChart(rankedSorted);

    const chartToSave = rankedSorted.map(t => ({
      ...t,
      url: t.url && t.url.startsWith('data:') ? '' : t.url
    }));

    StorageService.save('huevify_daily_chart', chartToSave);
    StorageService.save('huevify_last_chart_update', publicationPoint.toISOString());

    if (isSupabaseConfigured()) {
      SupabaseService.saveDailyChart(
        chartToSave,
        dailyPlaysMap,
        publicationPoint.toISOString()
      ).catch(e => console.warn('Supabase saveDailyChart error:', e));
    }
  };

  // --- Daily Top 25 Chart Lifecycle & Automatic 21:00 UTC+3 Scheduler ---
  useEffect(() => {
    if (tracks.length === 0 || !currentUser?.id) return;

    const checkAndInitializeChart = async () => {
      const latestPt = getLatestPublicationPoint();
      const latestISO = latestPt.toISOString();
      const savedLastUpdate = StorageService.load<string | null>('huevify_last_chart_update', null);
      const savedChart = StorageService.load<DailyChartTrack[]>('huevify_daily_chart', []);
      const ranksComputedAt = StorageService.load<string>('huevify_chart_ranks_computed_at', '');
      const hasLegacyTrackIds = tracksRef.current.some(track => (track.legacyIds || []).length > 0);

      // 1. If local storage already has valid, full static chart for latestPt, keep it without network calls!
      if (!hasLegacyTrackIds && savedLastUpdate && savedLastUpdate === latestISO && savedChart.length > 0) {
        const hasAllRanks = savedChart.every(t => t.rankChange !== undefined);
        if (hasAllRanks || ranksComputedAt === latestISO) {
          setDailyChart(savedChart);
          return;
        }
        const enriched = await computeRankChangesFromSupabaseLogs(savedChart, latestPt, tracksRef.current);
        StorageService.save('huevify_daily_chart', enriched);
        setDailyChart(enriched);
        return;
      }

      // 2. Check Supabase! If Supabase has published chart for latestPt, adopt it directly!
      if (isSupabaseConfigured()) {
        const remoteData = await SupabaseService.fetchDailyChart();
        if (remoteData && remoteData.lastUpdate === latestISO && Array.isArray(remoteData.chart) && remoteData.chart.length > 0) {
          if (hasLegacyTrackIds) {
            await computeAndPublishDailyChart(latestPt);
            return;
          }
          const hasAllRanks = remoteData.chart.every(t => t.rankChange !== undefined);
          if (hasAllRanks) {
            setDailyChart(remoteData.chart);
            StorageService.save('huevify_daily_chart', remoteData.chart);
            StorageService.save('huevify_last_chart_update', remoteData.lastUpdate);
            StorageService.save('huevify_chart_ranks_computed_at', latestISO);
            StorageService.save('huevify_sync_daily_chart_at', Date.now());
            return;
          }
          const enriched = await computeRankChangesFromSupabaseLogs(remoteData.chart, latestPt, tracksRef.current);
          setDailyChart(enriched);
          StorageService.save('huevify_daily_chart', enriched);
          StorageService.save('huevify_last_chart_update', remoteData.lastUpdate);
          StorageService.save('huevify_sync_daily_chart_at', Date.now());
          return;
        }
      }

      // 3. Only if neither has it and tracks are populated, compute and publish
      if (tracksRef.current.length >= 5) {
        await computeAndPublishDailyChart(latestPt);
      }
    };

    checkAndInitializeChart();

    // Schedule exact timer for next 21:00 UTC+3 (18:00 UTC)
    let timeoutId: any = null;
    const scheduleNextDailyUpdate = () => {
      const nextPt = getNextPublicationPoint();
      const msUntilNext = Math.max(1000, nextPt.getTime() - Date.now());

      timeoutId = setTimeout(async () => {
        const pubPt = getLatestPublicationPoint();
        await computeAndPublishDailyChart(pubPt);
        scheduleNextDailyUpdate();
      }, msUntilNext);
    };

    scheduleNextDailyUpdate();

    // Periodic check every 5 minutes (handles system clock jumps, wakeup from sleep, idle tabs)
    const interval = setInterval(async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const latestPt = getLatestPublicationPoint();
      const savedLastUpdate = StorageService.load<string | null>('huevify_last_chart_update', null);
      if (!savedLastUpdate || new Date(savedLastUpdate).getTime() < latestPt.getTime()) {
        if (isSupabaseConfigured()) {
          const remoteData = await SupabaseService.fetchDailyChart();
          if (remoteData && remoteData.lastUpdate === latestPt.toISOString() && Array.isArray(remoteData.chart) && remoteData.chart.length > 0) {
            setDailyChart(remoteData.chart);
            StorageService.save('huevify_daily_chart', remoteData.chart);
            StorageService.save('huevify_last_chart_update', remoteData.lastUpdate);
            StorageService.save('huevify_sync_daily_chart_at', Date.now());
            return;
          }
        }
        if (tracksRef.current.length >= 5) {
          computeAndPublishDailyChart(latestPt);
        }
      }
    }, 5 * 60 * 1000);

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      clearInterval(interval);
    };
  }, [tracks.length > 0, currentUser?.id]);

  // Keep track metadata (titles, covers) in sync in the daily chart if tracks list changes,
  // without altering the frozen dailyPlays values or rankings
  useEffect(() => {
    if (tracks.length === 0 || dailyChart.length === 0) return;
    setDailyChart(prev => {
      let hasChanges = false;
      const updated = prev.map(chartTrack => {
        const live = tracks.find(t => t.id === chartTrack.id);
        if (!live) return chartTrack;
        if (live.title !== chartTrack.title || live.cover !== chartTrack.cover || live.url !== chartTrack.url) {
          hasChanges = true;
          return {
            ...live,
            dailyPlays: chartTrack.dailyPlays,
            previousRank: chartTrack.previousRank,
            rankChange: chartTrack.rankChange
          };
        }
        return chartTrack;
      });
      return hasChanges ? updated : prev;
    });
  }, [tracks]);

  // --- Weekly Top 25 Chart Engine (Thursdays 21:00 UTC+3 / 18:00 UTC) ---
  const computeAndPublishWeeklyChart = async (publicationPoint: Date) => {
    if (isSupabaseConfigured()) {
      const existing = await SupabaseService.fetchWeeklyChart();
      if (existing && existing.lastUpdate === publicationPoint.toISOString() && Array.isArray(existing.chart) && existing.chart.length > 0) {
        const shouldRebuildForLegacyIds = tracksRef.current.some(track => {
          const legacyChartRowExists = (track.legacyIds || []).some(id =>
            existing.chart.some(item => item.id === id)
          );
          const legacyPlays = (track.legacyIds || []).reduce(
            (sum, id) => sum + (existing.snapshot[id] || 0),
            0
          );
          if (legacyPlays <= 0) return legacyChartRowExists;
          const publishedTrack = existing.chart.find(item => item.id === track.id);
          const currentWeekly = publishedTrack ? (publishedTrack.weeklyPlays ?? publishedTrack.dailyPlays) : 0;
          return !publishedTrack || currentWeekly !== (existing.snapshot[track.id] || 0) + legacyPlays;
        });
        if (!shouldRebuildForLegacyIds) {
          setWeeklyChart(existing.chart);
          StorageService.save('huevify_weekly_chart', existing.chart);
          StorageService.save('huevify_last_weekly_chart_update', existing.lastUpdate);
          return;
        }
      }
    }

    const cycleEnd = publicationPoint;
    const cycleStart = new Date(publicationPoint.getTime() - 7 * 24 * 60 * 60 * 1000);

    let weeklyPlaysMap: Record<string, number> = {};
    let isFromSupabase = false;

    if (isSupabaseConfigured()) {
      const rangePlays = await SupabaseService.fetchWeeklyPlaysRange(cycleStart.toISOString(), cycleEnd.toISOString());
      if (rangePlays) {
        weeklyPlaysMap = rangePlays;
        isFromSupabase = true;
      }
    }

    if (!isFromSupabase) {
      const localLogs = StorageService.load<Array<{ trackId: string; plays: number; timestamp: number }>>('huevify_play_logs', []);
      const periodLogs = localLogs.filter(l => l.timestamp >= cycleStart.getTime() && l.timestamp < cycleEnd.getTime());

      const bucketLogs: Record<string, number[]> = {};
      periodLogs.forEach(l => {
        const dayKey = Math.floor((l.timestamp - 18 * 60 * 60 * 1000) / (24 * 60 * 60 * 1000));
        const key = `${l.trackId}::${dayKey}`;
        if (!bucketLogs[key]) bucketLogs[key] = [];
        bucketLogs[key].push(l.plays || 1);
      });
      Object.entries(bucketLogs).forEach(([key, playsList]) => {
        const tid = key.split('::')[0];
        const validPlays = playsList.slice(0, 20);
        weeklyPlaysMap[tid] = (weeklyPlaysMap[tid] || 0) + validPlays.reduce((sum, p) => sum + p, 0);
      });
    }

    const availableTracks = tracksRef.current;
    if (availableTracks.length === 0 || artistAccountsRef.current.length === 0) return;
    weeklyPlaysMap = canonicalizeDailyPlays(weeklyPlaysMap, availableTracks);

    const verifiedArtistNames = new Set(
      artistAccountsRef.current
        .filter(a => a.isVerified === true)
        .map(a => (a.artistName || '').trim().toLowerCase())
    );

    const liveTracks = availableTracks.filter(t => {
      if (isTestTrack(t)) return false;
      const primaryArtist = (t.artist || '').trim().toLowerCase();
      return verifiedArtistNames.has(primaryArtist) ||
        (Array.isArray(t.mainArtists) && t.mainArtists.some(ma => verifiedArtistNames.has((ma || '').trim().toLowerCase())));
    });

    const chartData: WeeklyChartTrack[] = liveTracks
      .map((t): WeeklyChartTrack | null => {
        const rawWeekly = weeklyPlaysMap[t.id] || 0;
        if (rawWeekly <= 0) return null;
        return {
          ...t,
          dailyPlays: rawWeekly,
          weeklyPlays: rawWeekly,
          plays: Math.max(t.plays || 0, rawWeekly)
        };
      })
      .filter((t): t is WeeklyChartTrack => t !== null);

    if (Object.keys(weeklyPlaysMap).length > 0 && chartData.length === 0) {
      console.warn('Tracks catalog not fully loaded to match weekly plays, skipping weekly chart publication');
      return;
    }

    const sorted = chartData.sort((a, b) => {
      const aW = a.weeklyPlays ?? a.dailyPlays ?? 0;
      const bW = b.weeklyPlays ?? b.dailyPlays ?? 0;
      if (bW !== aW) return bW - aW;
      if ((b.plays || 0) !== (a.plays || 0)) return (b.plays || 0) - (a.plays || 0);
      return a.title.localeCompare(b.title);
    }).slice(0, 25);

    const rankedSorted = await computeRankChangesFromSupabaseLogs(sorted, publicationPoint, availableTracks, {
      cycleDurationMs: 7 * 24 * 60 * 60 * 1000,
      cachePrefix: 'huevify_prev_weekly_top25_cache_v1',
      ranksComputedAtKey: 'huevify_weekly_chart_ranks_computed_at',
      prevChartKey: 'huevify_previous_weekly_chart',
      isWeekly: true
    });

    setWeeklyChart(rankedSorted);

    const chartToSave = rankedSorted.map(t => ({
      ...t,
      url: t.url && t.url.startsWith('data:') ? '' : t.url
    }));

    StorageService.save('huevify_weekly_chart', chartToSave);
    StorageService.save('huevify_last_weekly_chart_update', publicationPoint.toISOString());

    if (isSupabaseConfigured()) {
      SupabaseService.saveWeeklyChart(
        chartToSave,
        weeklyPlaysMap,
        publicationPoint.toISOString()
      ).catch(e => console.warn('Supabase saveWeeklyChart error:', e));
    }
  };

  useEffect(() => {
    if (tracks.length === 0 || artistAccounts.length === 0 || !currentUser?.id) return;

    const checkAndInitializeWeeklyChart = async () => {
      const latestPt = getLatestWeeklyPublicationPoint();
      const latestISO = latestPt.toISOString();
      const savedLastUpdate = StorageService.load<string | null>('huevify_last_weekly_chart_update', null);
      const savedChart = StorageService.load<WeeklyChartTrack[]>('huevify_weekly_chart', []);
      const ranksComputedAt = StorageService.load<string>('huevify_weekly_chart_ranks_computed_at', '');
      const hasLegacyTrackIds = tracksRef.current.some(track => (track.legacyIds || []).length > 0);

      if (!hasLegacyTrackIds && savedLastUpdate && savedLastUpdate === latestISO && savedChart.length > 0) {
        const hasAllRanks = savedChart.every(t => t.rankChange !== undefined);
        if (hasAllRanks || ranksComputedAt === latestISO) {
          setWeeklyChart(savedChart);
          return;
        }
        const enriched = await computeRankChangesFromSupabaseLogs(savedChart, latestPt, tracksRef.current, {
          cycleDurationMs: 7 * 24 * 60 * 60 * 1000,
          cachePrefix: 'huevify_prev_weekly_top25_cache_v1',
          ranksComputedAtKey: 'huevify_weekly_chart_ranks_computed_at',
          prevChartKey: 'huevify_previous_weekly_chart',
          isWeekly: true
        });
        StorageService.save('huevify_weekly_chart', enriched);
        setWeeklyChart(enriched);
        return;
      }

      if (isSupabaseConfigured()) {
        const remoteData = await SupabaseService.fetchWeeklyChart();
        if (remoteData && remoteData.lastUpdate === latestISO && Array.isArray(remoteData.chart) && remoteData.chart.length > 0) {
          if (hasLegacyTrackIds) {
            await computeAndPublishWeeklyChart(latestPt);
            return;
          }
          const hasAllRanks = remoteData.chart.every(t => t.rankChange !== undefined);
          if (hasAllRanks) {
            setWeeklyChart(remoteData.chart);
            StorageService.save('huevify_weekly_chart', remoteData.chart);
            StorageService.save('huevify_last_weekly_chart_update', remoteData.lastUpdate);
            StorageService.save('huevify_weekly_chart_ranks_computed_at', latestISO);
            StorageService.save('huevify_sync_weekly_chart_at', Date.now());
            return;
          }
          const enriched = await computeRankChangesFromSupabaseLogs(remoteData.chart, latestPt, tracksRef.current, {
            cycleDurationMs: 7 * 24 * 60 * 60 * 1000,
            cachePrefix: 'huevify_prev_weekly_top25_cache_v1',
            ranksComputedAtKey: 'huevify_weekly_chart_ranks_computed_at',
            prevChartKey: 'huevify_previous_weekly_chart',
            isWeekly: true
          });
          setWeeklyChart(enriched);
          StorageService.save('huevify_weekly_chart', enriched);
          StorageService.save('huevify_last_weekly_chart_update', remoteData.lastUpdate);
          StorageService.save('huevify_sync_weekly_chart_at', Date.now());
          return;
        }
      }

      if (tracksRef.current.length >= 5) {
        await computeAndPublishWeeklyChart(latestPt);
      }
    };

    checkAndInitializeWeeklyChart();

    let timeoutId: any = null;
    const scheduleNextWeeklyUpdate = () => {
      const nextPt = getNextWeeklyPublicationPoint();
      const msUntilNext = Math.max(1000, nextPt.getTime() - Date.now());

      timeoutId = setTimeout(async () => {
        const pubPt = getLatestWeeklyPublicationPoint();
        await computeAndPublishWeeklyChart(pubPt);
        scheduleNextWeeklyUpdate();
      }, msUntilNext);
    };

    scheduleNextWeeklyUpdate();

    const interval = setInterval(async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const latestPt = getLatestWeeklyPublicationPoint();
      const savedLastUpdate = StorageService.load<string | null>('huevify_last_weekly_chart_update', null);
      if (!savedLastUpdate || new Date(savedLastUpdate).getTime() < latestPt.getTime()) {
        if (isSupabaseConfigured()) {
          const remoteData = await SupabaseService.fetchWeeklyChart();
          if (remoteData && remoteData.lastUpdate === latestPt.toISOString() && Array.isArray(remoteData.chart) && remoteData.chart.length > 0) {
            setWeeklyChart(remoteData.chart);
            StorageService.save('huevify_weekly_chart', remoteData.chart);
            StorageService.save('huevify_last_weekly_chart_update', remoteData.lastUpdate);
            StorageService.save('huevify_sync_weekly_chart_at', Date.now());
            return;
          }
        }
        if (tracksRef.current.length >= 5) {
          computeAndPublishWeeklyChart(latestPt);
        }
      }
    }, 5 * 60 * 1000);

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      clearInterval(interval);
    };
  }, [tracks.length > 0, currentUser?.id]);

  // Keep track metadata in sync in the weekly chart without altering frozen rankings
  useEffect(() => {
    if (tracks.length === 0 || weeklyChart.length === 0) return;
    setWeeklyChart(prev => {
      let hasChanges = false;
      const updated = prev.map(chartTrack => {
        const live = tracks.find(t => t.id === chartTrack.id);
        if (!live) return chartTrack;
        if (live.title !== chartTrack.title || live.cover !== chartTrack.cover || live.url !== chartTrack.url) {
          hasChanges = true;
          return {
            ...live,
            dailyPlays: chartTrack.dailyPlays,
            weeklyPlays: chartTrack.weeklyPlays ?? chartTrack.dailyPlays,
            previousRank: chartTrack.previousRank,
            rankChange: chartTrack.rankChange
          };
        }
        return chartTrack;
      });
      return hasChanges ? updated : prev;
    });
  }, [tracks]);

  // --- Album Cover Logic ---
  const getAlbumCover = (albumId: string): string => {
      const album = albums.find(a => a.id === albumId);
      if (!album || !album.covers || album.covers.length === 0) return "";
      // albumCoverIndexes is loaded from user-specific settings
      const index = appSettings.albumCoverIndexes[albumId] || 0;
      return album.covers[index] || album.covers[0];
  };

  const getTrackCover = (track: Track, explicitAlbumId?: string): string => {
      if (!track) return "";
      
      // 1. Explicit album context passed in (only if album contains this track)
      if (explicitAlbumId) {
          const album = albums.find(a => a.id === explicitAlbumId && a.trackIds && a.trackIds.includes(track.id));
          if (album) return getAlbumCover(album.id);
      }

      // 2. If track is currently playing and activePlaybackAlbumId is set (only if active album contains this track)
      if (currentTrack && currentTrack.id === track.id && activePlaybackAlbumId) {
          const album = albums.find(a => a.id === activePlaybackAlbumId && a.trackIds && a.trackIds.includes(track.id));
          if (album) return getAlbumCover(album.id);
      }

      // 3. Find album matching track.album title AND containing track.id
      let album = albums.find(a => a.title === track.album && a.trackIds && a.trackIds.includes(track.id));
      
      // 4. Fallback: find any album in catalog containing track.id
      if (!album) {
          album = albums.find(a => a.trackIds && a.trackIds.includes(track.id));
      }

      // 5. Fallback: find album matching track.album title
      if (!album) {
          album = albums.find(a => a.title === track.album);
      }

      if (album) {
          return getAlbumCover(album.id);
      }
      return track.cover;
  };

  const getArtistAvatar = (artistName: string): string | undefined => {
      if (!artistName) return undefined;
      const clean = artistName.trim().toLowerCase();

      // 1. Check logged-in artist account
      if (currentArtist && (currentArtist.artistName || '').trim().toLowerCase() === clean && currentArtist.avatar) {
          return currentArtist.avatar;
      }

      // 2. Check registered artist accounts (approved first, then any with avatar)
      const approvedAcc = artistAccounts.find(
          a => (a.artistName || '').trim().toLowerCase() === clean && a.status === 'APPROVED' && a.avatar
      );
      if (approvedAcc?.avatar) return approvedAcc.avatar;

      const anyAcc = artistAccounts.find(
          a => (a.artistName || '').trim().toLowerCase() === clean && a.avatar
      );
      if (anyAcc?.avatar) return anyAcc.avatar;

      // 3. Fallback: if no avatar is set in artist profile, check artist's top track (same fallback as in artist card)
      const artistTracks = tracks.filter(
          t => (t.artist || '').trim().toLowerCase() === clean || 
               (t.mainArtists && t.mainArtists.some(m => (m || '').trim().toLowerCase() === clean))
      );
      if (artistTracks.length > 0) {
          const topTrack = [...artistTracks].sort((a, b) => (b.plays || 0) - (a.plays || 0))[0];
          if (topTrack) return getTrackCover(topTrack);
      }

      return undefined;
  };

  const changeAlbumCover = (albumId: string, index: number) => {
      updateSettings({
          albumCoverIndexes: {
              ...appSettings.albumCoverIndexes,
              [albumId]: index
          }
      });
  };

  // --- Dynamic Accent Color from Playing Track Cover ---
  useEffect(() => {
    if (!appSettings.accentFromCover || !currentTrack) {
      setDynamicAccentColor(null);
      return;
    }

    const coverUrl = getTrackCover(currentTrack);
    if (!coverUrl) {
      setDynamicAccentColor(null);
      return;
    }

    const normalizeAccentRgb = (rgb: [number, number, number]): string => {
      const [r, g, b] = rgb;
      const rN = r / 255;
      const gN = g / 255;
      const bN = b / 255;
      const max = Math.max(rN, gN, bN);
      const min = Math.min(rN, gN, bN);
      const d = max - min;
      let h = 0;
      const l = (max + min) / 2;
      const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));

      if (d !== 0) {
        if (max === rN) h = ((gN - bN) / d) % 6;
        else if (max === gN) h = (bN - rN) / d + 2;
        else h = (rN - gN) / d + 4;
        h *= 60;
        if (h < 0) h += 360;
      }

      // Keep hue faithful while lifting very dark covers so accents remain legible on dark UI
      const targetL = l < 0.52 ? 0.58 : l > 0.85 ? 0.82 : l;
      const targetS = s < 0.12 ? s : Math.min(0.88, Math.max(s, 0.55));

      const c = (1 - Math.abs(2 * targetL - 1)) * targetS;
      const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
      const m = targetL - c / 2;
      let rOut = 0;
      let gOut = 0;
      let bOut = 0;
      if (h < 60) { rOut = c; gOut = x; }
      else if (h < 120) { rOut = x; gOut = c; }
      else if (h < 180) { gOut = c; bOut = x; }
      else if (h < 240) { gOut = x; bOut = c; }
      else if (h < 300) { rOut = x; bOut = c; }
      else { rOut = c; bOut = x; }

      const toHex = (v: number) => Math.max(0, Math.min(255, Math.round((v + m) * 255))).toString(16).padStart(2, '0');
      return `#${toHex(rOut)}${toHex(gOut)}${toHex(bOut)}`;
    };

    const cached = getCachedColor(coverUrl);
    if (cached) {
      setDynamicAccentColor(normalizeAccentRgb(cached.rgb));
      return;
    }

    let cancelled = false;
    extractColorFromImage(coverUrl, `${currentTrack.artist}-${currentTrack.title}`)
      .then((palette) => {
        if (!cancelled) {
          setDynamicAccentColor(normalizeAccentRgb(palette.rgb));
        }
      })
      .catch(() => {
        if (!cancelled) setDynamicAccentColor(null);
      });

    return () => {
      cancelled = true;
    };
  }, [appSettings.accentFromCover, currentTrack?.id, currentTrack?.cover, albums]);

  // --- Settings Injection Effect ---
  useEffect(() => {
    const color = (appSettings.accentFromCover && dynamicAccentColor)
      ? dynamicAccentColor
      : (appSettings.accentColor || '#1ed760');
    const styleId = 'huevify-theme-override';
    let styleTag = document.getElementById(styleId);
    if (!styleTag) {
        styleTag = document.createElement('style');
        styleTag.id = styleId;
        document.head.appendChild(styleTag);
    }

    const hexOrColorToRgba = (colorStr: string, alpha: number): string => {
      if (!colorStr) return `rgba(30, 215, 96, ${alpha})`;
      if (colorStr.startsWith('#')) {
        let hex = colorStr.slice(1);
        if (hex.length === 3) {
          hex = hex.split('').map(c => c + c).join('');
        }
        const r = parseInt(hex.substring(0, 2), 16) || 0;
        const g = parseInt(hex.substring(2, 4), 16) || 0;
        const b = parseInt(hex.substring(4, 6), 16) || 0;
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
      }
      if (colorStr.startsWith('rgb')) {
        const match = colorStr.match(/\d+/g);
        if (match && match.length >= 3) {
          return `rgba(${match[0]}, ${match[1]}, ${match[2]}, ${alpha})`;
        }
      }
      return colorStr;
    };

    const glowMedium = hexOrColorToRgba(color, 0.45);
    const glowSubtle = hexOrColorToRgba(color, 0.25);
    const glowStrong = hexOrColorToRgba(color, 0.7);

    styleTag.innerHTML = `
        :root {
          --color-primary: ${color};
          --primary-glow: ${glowMedium};
          --primary-glow-subtle: ${glowSubtle};
          --primary-glow-strong: ${glowStrong};
        }
        .text-primary { color: ${color} !important; }
        .bg-primary { background-color: ${color} !important; }
        .border-primary { border-color: ${color} !important; }
        .accent-primary { accent-color: ${color} !important; }
        .group:hover .group-hover\\:text-primary { color: ${color} !important; }
        .group:hover .group-hover\\:bg-primary { background-color: ${color} !important; }
        .selection\\:bg-primary::selection { background-color: ${color} !important; }
        .range-slider::-webkit-slider-thumb:hover { background-color: ${color} !important; }
        .shadow-primary-glow { box-shadow: 0 8px 24px ${glowMedium}, inset 0 1px 0 rgba(255,255,255,0.6) !important; }
        .shadow-primary-glow-sm { box-shadow: 0 4px 16px ${glowMedium}, inset 0 1px 0 rgba(255,255,255,0.4) !important; }
        .shadow-primary-glow-lg { box-shadow: 0 12px 32px ${glowStrong}, inset 0 1px 0 rgba(255,255,255,0.6) !important; }
        .group:hover .group-hover\\:shadow-primary-glow { box-shadow: 0 8px 24px ${glowMedium}, inset 0 1px 0 rgba(255,255,255,0.5) !important; }
    `;
  }, [appSettings.accentColor, appSettings.accentFromCover, dynamicAccentColor]);

  // --- Playlist Loading & Account Isolation ---
  useEffect(() => {
    let allPlaylists = StorageService.load<Playlist[]>('huevify_playlists', []);
    
    // Create unique Liked playlist per user
    if (currentUser) {
        const likedId = `liked_${currentUser.id}`;
        // Only create if it doesn't exist AND we are filtering by exact ID later
        if (!allPlaylists.find(p => p.id === likedId)) {
            const likedPl: Playlist = { 
                id: likedId, 
                name: 'Liked Songs', 
                tracks: [], 
                isSystem: true, 
                description: 'Your favorite tracks',
                ownerId: currentUser.id
            };
            allPlaylists = [likedPl, ...allPlaylists];
            StorageService.save('huevify_playlists', allPlaylists);
        }
    }
    setPlaylistsIfChanged(allPlaylists);
  }, [currentUser?.id]);

  // --- Settings Methods ---
  const updateSettings = (newSettings: Partial<AppSettings>) => {
      if (!currentUser) return;
      setAppSettingsState(prev => {
          const updated = { ...prev, ...newSettings };
          // Save to user-specific key
          StorageService.save(`huevify_settings_${currentUser.id}`, updated);
          notifySync('SETTINGS_UPDATE');
          return updated;
      });
  };

  const updateUserProfile = (data: Partial<User>): { success: boolean; message?: string } => {
      if (!currentUser) return { success: false, message: "Not logged in" };
      const users = StorageService.load<User[]>('huevify_users', []);
      if (data.username && data.username !== currentUser.username) {
          if (users.some(u => u.username.toLowerCase() === data.username!.trim().toLowerCase())) {
              return { success: false, message: "Username already taken" };
          }
      }
      const updatedUser = { ...currentUser, ...data };
      const safeUser = { ...updatedUser, password: '' };
      const updatedUsersList = users.map(u => u.id === currentUser.id ? safeUser : { ...u, password: '' });
      StorageService.save('huevify_users', updatedUsersList);
      StorageService.save('huevify_current_user', safeUser);
      setCurrentUser(safeUser);
      if (data.displayName || data.avatar) {
          const allPlaylists = StorageService.load<Playlist[]>('huevify_playlists', []);
          const updatedPlaylists = allPlaylists.map(p => {
              if (p.ownerId === currentUser.id) {
                  return { 
                      ...p, 
                      creatorName: data.displayName || p.creatorName,
                      creatorAvatar: data.avatar || p.creatorAvatar
                  };
              }
              return p;
          });
          StorageService.save('huevify_playlists', updatedPlaylists);
          setPlaylists(updatedPlaylists);
          notifySync('PLAYLISTS_UPDATE', updatedPlaylists);
          if (isSupabaseConfigured()) {
            updatedPlaylists.filter(p => p.ownerId === currentUser.id).forEach(p => {
              SupabaseService.savePlaylist(p).catch(e => console.warn('Supabase sync playlist creator error:', e));
            });
          }
      }
      if (isSupabaseConfigured()) {
          SupabaseService.saveUser(updatedUser).catch(e => console.warn('Supabase save user error:', e));
      }
      return { success: true };
  };

  // --- Auth Methods ---
  const login = async (username: string, pass: string): Promise<boolean> => {
    const trimmedUser = username.trim();
    const users = StorageService.load<User[]>('huevify_users', []);
    const user = isSupabaseConfigured()
      ? await SupabaseService.verifyUserLogin(trimmedUser, pass)
      : users.find(u => u.username.toLowerCase() === trimmedUser.toLowerCase() && Boolean(u.password) && u.password === pass) || null;
    if (user) {
        const safeUser = { ...user, password: '' };
        setCurrentUser(safeUser);
        StorageService.save('huevify_current_user', safeUser);

        // Load or ensure user's liked songs playlist
        const likedId = `liked_${safeUser.id}`;
        let localPls = StorageService.load<Playlist[]>('huevify_playlists', []);
        localPls = ensureUserLikedPlaylist(localPls, safeUser);
        setPlaylists(localPls);
        return true;
    }
    return false;
  };

  const register = async (newUser: Omit<User, 'id'>): Promise<boolean> => {
      const trimmedUser = newUser.username.trim();
      const users = StorageService.load<User[]>('huevify_users', []);
      if (users.some(u => u.username.toLowerCase() === trimmedUser.toLowerCase())) {
          return false; // User exists in local storage
      }
      if (isSupabaseConfigured()) {
          try {
              const remoteExists = await SupabaseService.checkUsernameExists(trimmedUser);
              if (remoteExists === true) {
                  return false; // User already exists in Supabase
              }
              if (remoteExists === null && await SupabaseService.fetchUserByUsername(trimmedUser)) {
                  return false;
              }
          } catch (e) {
              console.warn('Check existing user error:', e);
          }
      }
      const nowISO = new Date(getGlobalNowMs()).toISOString();
      const user: User = { ...newUser, username: trimmedUser, id: `user_${Date.now()}`, createdAt: nowISO };
      const safeUser = { ...user, password: '' };
      const updatedUsers = [...users.map(existing => ({ ...existing, password: '' })), safeUser];
      StorageService.save('huevify_users', updatedUsers);
      setMyAccountCreatedAtRemote(nowISO);
      setMyUserVerification(null);
      setMyActiveRestriction(null);
      setMyUserVerificationLoaded(true);
      verificationPromptShownForRef.current = user.id;
      setCurrentUser(safeUser);
      StorageService.save('huevify_current_user', safeUser);
      setUserVerificationPromptOpen(true);
      if (isSupabaseConfigured()) {
          SupabaseService.saveUser(user).catch(e => console.warn('Supabase register user error:', e));
      }
      return true;
  };

  const logout = () => {
      setCurrentUser(null);
      StorageService.save('huevify_current_user', null);
      logoutArtistHub(); // Clean up artist/mod sessions too
      setProfileModalOpen(false);
      setIsPlaying(false);
      if (pendingTrackLoadTimerRef.current) {
        clearTimeout(pendingTrackLoadTimerRef.current);
        pendingTrackLoadTimerRef.current = null;
      }
      if (crossfadeIntervalRef.current) {
        clearInterval(crossfadeIntervalRef.current);
        crossfadeIntervalRef.current = null;
      }
      clearAudioRetry();
      audioRefA.current.pause();
      audioRefA.current.preload = 'none';
      audioRefA.current.removeAttribute('src');
      audioRefA.current.src = '';
      audioRefB.current.pause();
      audioRefB.current.preload = 'none';
      audioRefB.current.removeAttribute('src');
      audioRefB.current.src = '';
      setCurrentTrack(null);
      setWrapped2026Summary(null);
      if (typeof window !== 'undefined' && window.location.hash === '#/wrapped/2026') {
        window.location.hash = '';
      }
      setViewInternal({ type: 'HOME' });
  };

  useEffect(() => {
    if (!currentUser) {
      setListeningHistory([]);
      setListeningHistoryUserId(null);
      setListeningHistorySyncedUserId(null);
      return;
    }

    let active = true;
    const userId = currentUser.id;
    const cacheKey = `huevify_listening_history_${userId}`;
    const historySyncKey = `huevify_sync_history_${userId}_v2_at`;
    const historySyncDateKey = `huevify_sync_history_${userId}_v2_date`;
    const cutoff = Date.now() - 3 * 365 * 24 * 60 * 60 * 1000;
    const normalizeHistory = (entries: Array<{ trackId: string; timestamp: number }>) => {
      const uniqueEntries = new Map<string, { trackId: string; timestamp: number }>();
      entries.forEach(entry => {
        if (!entry.trackId || !Number.isFinite(entry.timestamp) || entry.timestamp < cutoff) return;
        uniqueEntries.set(`${entry.trackId}:${entry.timestamp}`, entry);
      });
      return Array.from(uniqueEntries.values())
        .sort((left, right) => right.timestamp - left.timestamp || left.trackId.localeCompare(right.trackId))
        .slice(0, 5000);
    };

    const cachedHistory = StorageService.load<Array<{ trackId: string; timestamp: number }>>(cacheKey, []);
    const localHistory = StorageService
      .load<UserStreamRecord[]>('huevify_stream_history', [])
      .filter(entry => entry.userId === `user_${userId}` || entry.userId === userId)
      .map(entry => ({ trackId: entry.trackId, timestamp: entry.timestamp }));
    const initialHistory = normalizeHistory([...cachedHistory, ...localHistory]);
    setListeningHistoryUserId(userId);
    setListeningHistory(initialHistory);
    StorageService.save(cacheKey, initialHistory);

    const lastHistorySync = StorageService.load<number>(historySyncKey, 0);
    const lastHistorySyncDate = StorageService.load<string>(historySyncDateKey, '');
    const isHistoryFresh =
      cachedHistory.length > 0 &&
      lastHistorySyncDate === dailyDateKey &&
      Date.now() - lastHistorySync < 15 * 60 * 1000;

    if (!isSupabaseConfigured()) {
      historyLoadSucceededRef.current[userId] = true;
      setListeningHistorySyncedUserId(userId);
    } else if (!isHistoryFresh) {
      SupabaseService.fetchUserListeningHistory(`user_${userId}`, undefined, 5000).then(remoteHistory => {
        if (!active) return;
        if (!remoteHistory) {
          historyLoadSucceededRef.current[userId] = false;
          setListeningHistorySyncedUserId(userId);
          return;
        }

        const latestLocalHistory = StorageService
          .load<UserStreamRecord[]>('huevify_stream_history', [])
          .filter(entry => entry.userId === `user_${userId}` || entry.userId === userId)
          .map(entry => ({ trackId: entry.trackId, timestamp: entry.timestamp }));
        const refreshedHistory = normalizeHistory([...remoteHistory, ...latestLocalHistory]);
        historyLoadSucceededRef.current[userId] = true;
        setListeningHistoryUserId(userId);
        setListeningHistory(refreshedHistory);
        setListeningHistorySyncedUserId(userId);
        StorageService.save(cacheKey, refreshedHistory);
        StorageService.save(historySyncKey, Date.now());
        StorageService.save(historySyncDateKey, dailyDateKey);
      }).catch(error => {
        console.warn('Failed to refresh listening history:', error);
        if (active) {
          historyLoadSucceededRef.current[userId] = false;
          setListeningHistorySyncedUserId(userId);
        }
      });
    } else {
      historyLoadSucceededRef.current[userId] = true;
      setListeningHistorySyncedUserId(userId);
    }

    return () => {
      active = false;
    };
  }, [currentUser?.id, dailyDateKey]);

  useEffect(() => {
    if (!isSupabaseConfigured() || !currentUser?.id) return;

    let active = true;
    let timeoutId: number | null = null;

    const refreshMonthlyTrackPlays = async () => {
      if (!active) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const currentSlot = getCurrentQuarterHourSlotMs();
      const cached = StorageService.load<CachedMonthlyTrackPlays | null>(MONTHLY_PLAY_CACHE_KEY, null);
      if (cached && cached.cachedAt >= currentSlot) {
        setMonthlyPlaysStatus('ready');
        return;
      }

      if (!cached || cached.cachedAt <= 0) {
        setMonthlyPlaysStatus('loading');
      }

      const from = new Date(getMonthlyPlayWindowStart(Date.now()));
      const monthlyPlays = await SupabaseService.fetchDailyPlaysSince(from.toISOString());
      if (!active) return;
      if (monthlyPlays === null) {
        if (!cached || cached.cachedAt <= 0) {
          setMonthlyPlaysStatus('error');
        }
        return;
      }

      const nextCache: CachedMonthlyTrackPlays = {
        cachedAt: Date.now(),
        plays: monthlyPlays
      };
      setMonthlyTrackPlays(monthlyPlays);
      setMonthlyPlaysStatus('ready');
      StorageService.save(MONTHLY_PLAY_CACHE_KEY, nextCache);
    };

    const scheduleNextSlot = () => {
      if (!active) return;
      const delay = Math.max(1000, getNextQuarterHourSlotMs() - Date.now() + 250);
      timeoutId = window.setTimeout(async () => {
        try {
          await refreshMonthlyTrackPlays();
        } catch (error) {
          console.warn('Failed to refresh 30-day artist play counts:', error);
          const cached = StorageService.load<CachedMonthlyTrackPlays | null>(MONTHLY_PLAY_CACHE_KEY, null);
          if (active && (!cached || cached.cachedAt <= 0)) {
            setMonthlyPlaysStatus('error');
          }
        }
        scheduleNextSlot();
      }, delay);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshMonthlyTrackPlays().catch(error => {
          console.warn('Failed to refresh 30-day artist play counts:', error);
        });
      }
    };

    const handleOnline = () => {
      refreshMonthlyTrackPlays().catch(error => {
        console.warn('Failed to refresh 30-day artist play counts:', error);
      });
    };

    refreshMonthlyTrackPlays().catch(error => {
      console.warn('Failed to refresh 30-day artist play counts:', error);
      const cached = StorageService.load<CachedMonthlyTrackPlays | null>(MONTHLY_PLAY_CACHE_KEY, null);
      if (active && (!cached || cached.cachedAt <= 0)) {
        setMonthlyPlaysStatus('error');
      }
    });
    scheduleNextSlot();
    window.addEventListener('online', handleOnline);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      active = false;
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      window.removeEventListener('online', handleOnline);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [currentUser?.id]);

  // --- Logic for Recs ---
  useEffect(() => {
    if (tracks.length === 0 || !currentUser) {
      setRecommendations(previous => previous.length ? [] : previous);
      return;
    }
    const activeHistory = listeningHistoryUserId === currentUser.id ? listeningHistory : [];
    const likedId = `liked_${currentUser.id}`;
    const likedPlaylist = playlists.find(p => p.id === likedId);
    const likedIds = likedPlaylist ? likedPlaylist.tracks : [];
    
    const upcomingAlbumTrackIds = new Set(
      albums.filter(a => a.isUpcoming || a.isAnnouncement).flatMap(a => a.trackIds || [])
    );
    const upcomingAlbumTitles = albums
      .filter(a => a.isUpcoming || a.isAnnouncement)
      .map(a => a.title.trim().toLowerCase());

    const tracksById = new Map(tracks.map(track => [track.id, track]));
    const canonicalTrackIds = new Map<string, string>();
    tracks.forEach(track => {
      canonicalTrackIds.set(track.id, track.id);
      (track.legacyIds || []).forEach(legacyId => canonicalTrackIds.set(legacyId, track.id));
    });

    const trackHistoryScores: Record<string, number> = {};
    const artistHistoryScores: Record<string, number> = {};
    const genreHistoryScores: Record<string, number> = {};
    const now = Date.now();
    const addTrackPreference = (track: Track, weight: number, countTrack: boolean) => {
      if (countTrack) {
        trackHistoryScores[track.id] = (trackHistoryScores[track.id] || 0) + weight;
      }
      const artists = new Set([track.artist, ...(track.mainArtists || [])]
        .map(artist => artist.trim().toLowerCase())
        .filter(Boolean));
      artists.forEach(artist => {
        artistHistoryScores[artist] = (artistHistoryScores[artist] || 0) + weight;
      });
      const genre = track.genre.trim().toLowerCase();
      if (genre) genreHistoryScores[genre] = (genreHistoryScores[genre] || 0) + weight;
    };

    activeHistory.forEach(entry => {
      const canonicalId = canonicalTrackIds.get(entry.trackId) || entry.trackId;
      const listenedTrack = tracksById.get(canonicalId);
      if (!listenedTrack) return;
      const daysAgo = Math.max(0, (now - entry.timestamp) / (24 * 60 * 60 * 1000));
      const recencyWeight = Math.pow(0.5, daysAgo / 45);
      addTrackPreference(listenedTrack, recencyWeight, true);
    });

    likedIds.forEach(trackId => {
      const canonicalId = canonicalTrackIds.get(trackId) || trackId;
      const likedTrack = tracksById.get(canonicalId);
      if (likedTrack) addTrackPreference(likedTrack, 2, false);
    });

    const candidates = tracks.filter(t => {
      if (likedIds.includes(t.id)) return false;
      if (t.isUnreleased || !t.url) return false;
      if (upcomingAlbumTrackIds.has(t.id)) return false;
      if (t.album && upcomingAlbumTitles.includes(t.album.trim().toLowerCase())) return false;
      if (isTrackBlocked(t)) return false;
      return true;
    });

    // Filter explicit if needed
    const filteredCandidates = appSettings.allowExplicitContent ? candidates : candidates.filter(t => !t.explicit);
    const seed = `${currentUser.id}:${new Date().toISOString().slice(0, 10)}`;
    const dailyTieBreaker = (trackId: string) => {
      let hash = 2166136261;
      const input = `${seed}:${trackId}`;
      for (let index = 0; index < input.length; index++) {
        hash = Math.imul(hash ^ input.charCodeAt(index), 16777619);
      }
      return hash >>> 0;
    };
    const recommendedTracks = [...filteredCandidates]
      .sort((left, right) => {
        const score = (track: Track) => {
          const artists = new Set([track.artist, ...(track.mainArtists || [])]
            .map(artist => artist.trim().toLowerCase())
            .filter(Boolean));
          const artistAffinity = Array.from(artists)
            .reduce((sum, artist) => sum + (artistHistoryScores[artist] || 0), 0);
          const genreAffinity = genreHistoryScores[track.genre.trim().toLowerCase()] || 0;
          const directAffinity = trackHistoryScores[track.id] || 0;
          return Math.log1p(directAffinity) * 4 +
            Math.log1p(artistAffinity) * 2.5 +
            Math.log1p(genreAffinity) * 1.5 +
            Math.log1p(Math.max(0, track.plays || 0)) * 0.1;
        };
        const scoreDifference = score(right) - score(left);
        return scoreDifference || dailyTieBreaker(left.id) - dailyTieBreaker(right.id);
      })
      .slice(0, 6);
    setRecommendations(previous =>
      previous.length === recommendedTracks.length &&
      previous.every((track, index) => track.id === recommendedTracks[index].id)
        ? previous
        : recommendedTracks
    );
  }, [tracks, albums, playlists, currentUser, listeningHistory, listeningHistoryUserId, appSettings.allowExplicitContent, blockedArtists, blockedTrackIds]);

  // --- Refresh Daily Mix key at 00:00 in user's local timezone ---
  useEffect(() => {
    let active = true;
    let midnightTimer: number | null = null;

    const syncDateKey = () => {
      if (!active) return;
      const nextKey = getLocalDateKey();
      setDailyDateKey(prev => (prev === nextKey ? prev : nextKey));
    };

    const scheduleMidnight = () => {
      if (!active) return;
      if (midnightTimer !== null) window.clearTimeout(midnightTimer);
      const delay = Math.max(1000, getNextLocalMidnightMs() - Date.now() + 250);
      midnightTimer = window.setTimeout(() => {
        syncDateKey();
        scheduleMidnight();
      }, delay);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncDateKey();
        scheduleMidnight();
      }
    };

    const handleWakeOrFocus = () => {
      syncDateKey();
      scheduleMidnight();
    };

    syncDateKey();
    scheduleMidnight();
    const fallbackPollId = window.setInterval(syncDateKey, 15_000);
    window.addEventListener('focus', handleWakeOrFocus);
    window.addEventListener('pageshow', handleWakeOrFocus);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    return () => {
      active = false;
      if (midnightTimer !== null) window.clearTimeout(midnightTimer);
      window.clearInterval(fallbackPollId);
      window.removeEventListener('focus', handleWakeOrFocus);
      window.removeEventListener('pageshow', handleWakeOrFocus);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
    };
  }, []);

  // --- Daily Mix (20 tracks, refreshed at 0:00 local time, synced across devices, last 50 unique tracks from track_play_logs + repeats + liked + genres/artists) ---
  useEffect(() => {
    if (tracks.length === 0 || !currentUser) {
      if (!currentUser) uploadedDailyMixKeyRef.current = null;
      setDailyMix(previous => (previous.length ? [] : previous));
      return;
    }

    const upcomingAlbumTrackIds = new Set(
      albums.filter(a => a.isUpcoming || a.isAnnouncement).flatMap(a => a.trackIds || [])
    );
    const upcomingAlbumTitles = new Set(
      albums
        .filter(a => a.isUpcoming || a.isAnnouncement)
        .map(a => a.title.trim().toLowerCase())
    );

    const playableCandidates = tracks.filter(t => {
      if (t.isUnreleased || !t.url) return false;
      if (!appSettings.allowExplicitContent && t.explicit) return false;
      if (upcomingAlbumTrackIds.has(t.id)) return false;
      if (t.album && upcomingAlbumTitles.has(t.album.trim().toLowerCase())) return false;
      if (isTrackBlocked(t)) return false;
      return true;
    });

    if (playableCandidates.length === 0) {
      setDailyMix(previous => (previous.length ? [] : previous));
      return;
    }

    const tracksById = new Map(tracks.map(track => [track.id, track]));
    const playableById = new Map(playableCandidates.map(track => [track.id, track]));
    const canonicalTrackIds = new Map<string, string>();
    tracks.forEach(track => {
      canonicalTrackIds.set(track.id, track.id);
      (track.legacyIds || []).forEach(legacyId => canonicalTrackIds.set(legacyId, track.id));
    });

    const dailyCacheKey = `huevify_daily_mix_${currentUser.id}`;
    const targetCount = Math.min(20, playableCandidates.length);
    const isAllCloudReady =
      !isSupabaseConfigured() ||
      (cloudCatalogSyncedUserId === currentUser.id &&
        userPrefsSyncedUserId === currentUser.id &&
        listeningHistorySyncedUserId === currentUser.id);

    const resolveTrackIds = (rawIds: string[]): Track[] => {
      const seen = new Set<string>();
      const out: Track[] = [];
      for (const rawId of rawIds) {
        const canonicalId = canonicalTrackIds.get(rawId) || rawId;
        if (seen.has(canonicalId)) continue;
        const matched = playableById.get(canonicalId);
        if (matched) {
          seen.add(canonicalId);
          out.push(matched);
        }
        if (out.length >= 20) break;
      }
      return out;
    };

    // 1. Prefer canonical cloud mix synced in user_preferences for today's dateKey
    const cloudMixForDay =
      remoteDailyMixUserId === currentUser.id ? remoteDailyMixByDate[dailyDateKey] : undefined;
    if (cloudMixForDay && Array.isArray(cloudMixForDay.trackIds) && cloudMixForDay.trackIds.length > 0) {
      const resolved = resolveTrackIds(cloudMixForDay.trackIds);
      if (resolved.length >= targetCount) {
        const sliced = resolved.slice(0, 20);
        StorageService.save(dailyCacheKey, {
          dateKey: dailyDateKey,
          trackIds: sliced.map(t => t.id),
          version: 2,
          cloudSynced: true
        });
        setDailyMix(prev =>
          prev.length === sliced.length && prev.every((t, i) => t.id === sliced[i].id) ? prev : sliced
        );
        return;
      }
    }

    // 2. Use local v2 cache while cloud sync completes (or if confirmed synced)
    const cachedMix = StorageService.load<{
      dateKey: string;
      trackIds: string[];
      version?: number;
      cloudSynced?: boolean;
    } | null>(dailyCacheKey, null);

    if (
      cachedMix &&
      cachedMix.version === 2 &&
      cachedMix.dateKey === dailyDateKey &&
      Array.isArray(cachedMix.trackIds)
    ) {
      const resolved = resolveTrackIds(cachedMix.trackIds);
      if (resolved.length >= targetCount && (!isAllCloudReady || cachedMix.cloudSynced)) {
        const sliced = resolved.slice(0, 20);
        setDailyMix(prev =>
          prev.length === sliced.length && prev.every((t, i) => t.id === sliced[i].id) ? prev : sliced
        );
        return;
      }
    }

    // Never compute/lock today's mix until cloud catalog, user preferences, and play logs have synced
    if (!isAllCloudReady) {
      return;
    }

    // 3. Deterministic computation anchored at local 00:00 (plays before dayStartMs freeze today's input across devices)
    const activeHistory = listeningHistoryUserId === currentUser.id ? listeningHistory : [];
    const sortedHistory = [...activeHistory].sort(
      (left, right) => right.timestamp - left.timestamp || left.trackId.localeCompare(right.trackId)
    );
    const dayStartMs = getLocalDayStartMs(dailyDateKey);
    const preMidnightHistory = sortedHistory.filter(entry => entry.timestamp < dayStartMs);
    const historySource = preMidnightHistory.length > 0 ? preMidnightHistory : sortedHistory;

    // Collect up to 50 distinct tracks from newest listening logs, counting all repeat plays within that window (e.g. 57 plays with 1 track played 8x = 50 unique tracks)
    const distinctWindowTrackIds = new Set<string>();
    const windowedEntries: Array<{ track: Track; timestamp: number }> = [];

    for (const entry of historySource) {
      const canonicalId = canonicalTrackIds.get(entry.trackId) || entry.trackId;
      const listenedTrack = tracksById.get(canonicalId);
      if (!listenedTrack) continue;
      if (!distinctWindowTrackIds.has(canonicalId) && distinctWindowTrackIds.size >= 50) {
        break;
      }
      distinctWindowTrackIds.add(canonicalId);
      windowedEntries.push({ track: listenedTrack, timestamp: entry.timestamp });
    }

    const likedId = `liked_${currentUser.id}`;
    const likedPlaylist = playlists.find(p => p.id === likedId || (p.id.startsWith('liked') && p.ownerId === currentUser.id));
    const likedIds = likedPlaylist ? likedPlaylist.tracks : [];
    const likedSet = new Set<string>();

    // Fallback seed only if user has zero cloud history, likes, or followed artists
    if (windowedEntries.length === 0 && likedIds.length === 0 && followedArtists.length === 0 && recentlyPlayed.length > 0) {
      recentlyPlayed.slice(0, 50).forEach((recentTrack, idx) => {
        const canonicalId = canonicalTrackIds.get(recentTrack.id) || recentTrack.id;
        const liveTrack = tracksById.get(canonicalId);
        if (liveTrack) {
          windowedEntries.push({ track: liveTrack, timestamp: dayStartMs - (idx + 1) * 60000 });
        }
      });
    }

    const trackPlayScores: Record<string, number> = {};
    const artistScores: Record<string, number> = {};
    const genreScores: Record<string, number> = {};

    const addSignals = (track: Track, weight: number, countPlay: boolean) => {
      if (countPlay) {
        trackPlayScores[track.id] = (trackPlayScores[track.id] || 0) + weight;
      }
      const artists = new Set(
        [track.artist, ...(track.mainArtists || [])]
          .map(a => a.trim().toLowerCase())
          .filter(Boolean)
      );
      artists.forEach(artist => {
        artistScores[artist] = (artistScores[artist] || 0) + weight;
      });
      const genre = (track.genre || '').trim().toLowerCase();
      if (genre) {
        genreScores[genre] = (genreScores[genre] || 0) + weight;
      }
    };

    const totalWindowEntries = Math.max(1, windowedEntries.length);
    windowedEntries.forEach(({ track }, index) => {
      // Newer plays get slightly higher weight (1.0 -> 0.55) while preserving repeat counts
      const positionWeight = 1 - (index / totalWindowEntries) * 0.45;
      addSignals(track, positionWeight, true);
    });

    likedIds.forEach(trackId => {
      const canonicalId = canonicalTrackIds.get(trackId) || trackId;
      likedSet.add(canonicalId);
      const likedTrack = tracksById.get(canonicalId);
      if (likedTrack) addSignals(likedTrack, 2.2, false);
    });

    followedArtists.forEach(artistName => {
      const clean = artistName.trim().toLowerCase();
      if (clean) artistScores[clean] = (artistScores[clean] || 0) + 1.5;
    });

    const dailyHash = (trackId: string): number => {
      let hash = 2166136261;
      const input = `daily_mix:${currentUser.id}:${dailyDateKey}:${trackId}`;
      for (let i = 0; i < input.length; i++) {
        hash = Math.imul(hash ^ input.charCodeAt(i), 16777619);
      }
      return hash >>> 0;
    };

    const scoredCandidates = [...playableCandidates].sort((left, right) => {
      const scoreTrack = (track: Track) => {
        const artists = new Set(
          [track.artist, ...(track.mainArtists || [])]
            .map(a => a.trim().toLowerCase())
            .filter(Boolean)
        );
        const artistAffinity = Array.from(artists).reduce(
          (sum, artist) => sum + (artistScores[artist] || 0),
          0
        );
        const genreAffinity = genreScores[(track.genre || '').trim().toLowerCase()] || 0;
        const playAffinity = trackPlayScores[track.id] || 0;
        const likedBonus = likedSet.has(track.id) ? 2.6 : 0;
        const dailyVariation = ((dailyHash(track.id) % 1000) / 1000) * 2.2;
        return (
          Math.log1p(artistAffinity) * 2.8 +
          Math.log1p(genreAffinity) * 2.1 +
          Math.log1p(playAffinity) * 1.9 +
          likedBonus +
          dailyVariation
        );
      };
      const diff = scoreTrack(right) - scoreTrack(left);
      if (Math.abs(diff) > 1e-9) return diff;
      const hashDiff = dailyHash(left.id) - dailyHash(right.id);
      return hashDiff !== 0 ? hashDiff : left.id.localeCompare(right.id);
    });

    // Diversify across primary artists (max 3 per artist on initial pass), then fill up to 20
    const selected: Track[] = [];
    const selectedIds = new Set<string>();
    const artistCounts: Record<string, number> = {};

    for (const candidate of scoredCandidates) {
      if (selected.length >= 20) break;
      const primary = (candidate.artist || '').trim().toLowerCase();
      if (primary && (artistCounts[primary] || 0) >= 3) continue;
      selected.push(candidate);
      selectedIds.add(candidate.id);
      if (primary) artistCounts[primary] = (artistCounts[primary] || 0) + 1;
    }

    if (selected.length < 20) {
      for (const candidate of scoredCandidates) {
        if (selected.length >= 20) break;
        if (selectedIds.has(candidate.id)) continue;
        selected.push(candidate);
        selectedIds.add(candidate.id);
      }
    }

    const selectedTrackIds = selected.map(t => t.id);
    const cloudConfirmed =
      !isSupabaseConfigured() ||
      (Boolean(prefsLoadSucceededRef.current[currentUser.id]) &&
        Boolean(historyLoadSucceededRef.current[currentUser.id]));

    StorageService.save(dailyCacheKey, {
      dateKey: dailyDateKey,
      trackIds: selectedTrackIds,
      version: 2,
      cloudSynced: cloudConfirmed
    });

    const uploadKey = `${currentUser.id}:${dailyDateKey}`;
    if (
      isSupabaseConfigured() &&
      cloudConfirmed &&
      selectedTrackIds.length > 0 &&
      uploadedDailyMixKeyRef.current !== uploadKey
    ) {
      uploadedDailyMixKeyRef.current = uploadKey;
      setRemoteDailyMixUserId(currentUser.id);
      setRemoteDailyMixByDate(prev => ({
        ...prev,
        [dailyDateKey]: { trackIds: selectedTrackIds, version: 2, updatedAt: Date.now() }
      }));
      SupabaseService.saveUserDailyMix(currentUser.id, dailyDateKey, selectedTrackIds).then(saved => {
        if (!saved && uploadedDailyMixKeyRef.current === uploadKey) {
          uploadedDailyMixKeyRef.current = null;
        }
      });
    }

    setDailyMix(prev =>
      prev.length === selected.length && prev.every((t, i) => t.id === selected[i].id) ? prev : selected
    );
  }, [
    tracks,
    albums,
    playlists,
    currentUser,
    listeningHistory,
    listeningHistoryUserId,
    listeningHistorySyncedUserId,
    cloudCatalogSyncedUserId,
    userPrefsSyncedUserId,
    remoteDailyMixUserId,
    remoteDailyMixByDate,
    recentlyPlayed,
    followedArtists,
    blockedArtists,
    blockedTrackIds,
    appSettings.allowExplicitContent,
    dailyDateKey
  ]);

  useEffect(() => {
    if(currentUser) {
        StorageService.save(`huevify_liked_albums_${currentUser.id}`, likedAlbumIds);
    }
  }, [likedAlbumIds, currentUser]);
  
  useEffect(() => {
    if(currentUser) {
        StorageService.save(`huevify_followed_artists_${currentUser.id}`, followedArtists);
    }
  }, [followedArtists, currentUser]);

  useEffect(() => {
    if (currentUser) {
      StorageService.save(`huevify_blocked_artists_${currentUser.id}`, blockedArtists);
    }
  }, [blockedArtists, currentUser]);

  useEffect(() => {
    if (currentUser) {
      StorageService.save(`huevify_blocked_tracks_${currentUser.id}`, blockedTrackIds);
    }
  }, [blockedTrackIds, currentUser]);

  // --- Navigation ---
  const syncWrappedHash = (_targetView: ViewState) => {
    if (typeof window === 'undefined') return;
    if (window.location.hash === '#/wrapped/2026') {
      try {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      } catch {
        window.location.hash = '';
      }
    }
  };

  const setView = (newView: ViewState) => {
    if (JSON.stringify(view) !== JSON.stringify(newView)) {
      setHistory(prev => [...prev, view]);
      setViewInternal(newView);
      syncWrappedHash(newView);
    }
    setMobilePlayerOpen(false);
  };

  const goToArtist = (artistName: string) => {
    setView({ type: 'ARTIST', id: artistName });
    setMobilePlayerOpen(false);
  }

  const goBack = () => {
    if (history.length > 0) {
      const prev = history[history.length - 1];
      setHistory(h => h.slice(0, -1));
      setViewInternal(prev);
      syncWrappedHash(prev);
    } else {
      setViewInternal({ type: 'HOME' });
      syncWrappedHash({ type: 'HOME' });
    }
  };

  const getArtistStats = (artistName: string): ArtistStats => {
    const artistPlayMap: Record<string, number> = {};
    tracks.forEach(track => {
        const trackIds = new Set([track.id, ...(track.legacyIds || [])]);
        const monthlyPlays = Array.from(trackIds)
            .reduce((sum, trackId) => sum + (monthlyTrackPlays[trackId] || 0), 0);
        const trackArtists = new Set(
            [track.artist, ...(track.mainArtists || [])]
                .map(name => name.trim().toLowerCase())
                .filter(Boolean)
        );
        trackArtists.forEach(name => {
            artistPlayMap[name] = (artistPlayMap[name] || 0) + monthlyPlays;
        });
    });
    
    const sortedArtists = Object.entries(artistPlayMap).sort(([, a], [, b]) => b - a);
    const targetClean = (artistName || '').trim().toLowerCase();
    const rankIndex = sortedArtists.findIndex(([name]) => name === targetClean);
    const totalPlays = artistPlayMap[targetClean] || 0;
    
    return { monthlyPlays: totalPlays, globalRank: rankIndex === -1 ? 999 : rankIndex + 1, status: monthlyPlaysStatus };
  };

  const toggleFollowArtist = (artistName: string) => {
    setFollowedArtists(prev => {
      const updated = prev.includes(artistName) ? prev.filter(a => a !== artistName) : [...prev, artistName];
      if (currentUser) {
        StorageService.save(`huevify_followed_artists_${currentUser.id}`, updated);
        StorageService.save(`huevify_followed_${currentUser.id}`, updated);
        if (isSupabaseConfigured()) {
          SupabaseService.saveUserPreferences(currentUser.id, { followedArtists: updated }).catch(e => console.warn('Supabase follow sync error:', e));
        }
      }
      return updated;
    });
  };
  const isArtistFollowed = (artistName: string) => followedArtists.includes(artistName);

  const normalizeArtistKey = (name?: string) => (name || '').trim().toLowerCase();

  const extractComparableArtists = (track: Track): string[] => {
    const out = new Set<string>();
    const addName = (raw?: string) => {
      if (!raw) return;
      const trimmed = raw.trim().toLowerCase();
      if (trimmed) out.add(trimmed);
      raw
        .split(/\s*,\s*|\s+&\s+|\s+feat\.?\s+|\s+ft\.?\s+|\s+with\s+/i)
        .map(s => s.trim().toLowerCase())
        .filter(Boolean)
        .forEach(part => out.add(part));
    };
    addName(track.artist);
    if (Array.isArray(track.mainArtists)) {
      track.mainArtists.forEach(addName);
    }
    return Array.from(out);
  };

  const isArtistBlocked = (artistName: string, list: string[] = blockedArtists): boolean => {
    const key = normalizeArtistKey(artistName);
    if (!key) return false;
    return list.some(a => normalizeArtistKey(a) === key);
  };

  const isTrackIdBlocked = (trackId: string, list: string[] = blockedTrackIds): boolean => {
    if (!trackId) return false;
    return list.includes(trackId);
  };

  const isTrackBlockedWith = (track: Track, artistsList: string[], tracksList: string[]): boolean => {
    if (!track) return false;
    if (tracksList.includes(track.id)) return true;
    if (Array.isArray(track.legacyIds) && track.legacyIds.some(lid => tracksList.includes(lid))) return true;
    if (artistsList.length === 0) return false;
    const blockedKeys = new Set(artistsList.map(normalizeArtistKey).filter(Boolean));
    return extractComparableArtists(track).some(a => blockedKeys.has(a));
  };

  const isTrackBlocked = (track: Track): boolean =>
    isTrackBlockedWith(track, blockedArtists, blockedTrackIds);

  const skipIfCurrentBlocked = (nextBlockedArtists: string[], nextBlockedTracks: string[]) => {
    if (!currentTrack) return;
    if (!isTrackBlockedWith(currentTrack, nextBlockedArtists, nextBlockedTracks)) return;
    const queueSource = currentQueue.length > 0 ? currentQueue : [];
    const currentIdx = queueSource.findIndex(t => t.id === currentTrack.id);
    let candidate: Track | undefined;
    if (currentIdx !== -1) {
      for (let i = 1; i < queueSource.length; i++) {
        const probe = queueSource[(currentIdx + i) % queueSource.length];
        if (!probe.isUnreleased && Boolean(probe.url) && !isTrackBlockedWith(probe, nextBlockedArtists, nextBlockedTracks)) {
          candidate = probe;
          break;
        }
      }
    }
    if (candidate) {
      playTrack(candidate, queueSource, getNextAlbumContext(candidate));
    } else {
      setIsPlaying(false);
      getActiveAudio().pause();
    }
  };

  const toggleBlockArtist = (artistName: string) => {
    const key = normalizeArtistKey(artistName);
    if (!key) return;
    const isEnLang = appSettings.language === 'English';
    const wasBlocked = blockedArtists.some(a => normalizeArtistKey(a) === key);
    const updated = wasBlocked
      ? blockedArtists.filter(a => normalizeArtistKey(a) !== key)
      : [...blockedArtists, artistName.trim()];

    setBlockedArtists(updated);
    if (currentUser) {
      StorageService.save(`huevify_blocked_artists_${currentUser.id}`, updated);
      if (isSupabaseConfigured()) {
        SupabaseService.saveUserPreferences(currentUser.id, {
          blockedArtists: updated
        }).catch(e => console.warn('Supabase blocked artists sync error:', e));
      }
    }

    if (!wasBlocked) {
      uploadedDailyMixKeyRef.current = null;
      setShuffleQueue(prev => prev.filter(t => !isTrackBlockedWith(t, updated, blockedTrackIds)));
      skipIfCurrentBlocked(updated, blockedTrackIds);
      showNotification(
        isEnLang ? `${artistName} is now blocked` : `Артист ${artistName} заблокирован`,
        'info'
      );
    } else {
      showNotification(
        isEnLang ? `${artistName} is unblocked` : `Артист ${artistName} разблокирован`,
        'success'
      );
    }
  };

  const toggleBlockTrack = (trackId: string) => {
    if (!trackId) return;
    const isEnLang = appSettings.language === 'English';
    const wasBlocked = blockedTrackIds.includes(trackId);
    const updated = wasBlocked
      ? blockedTrackIds.filter(id => id !== trackId)
      : [...blockedTrackIds, trackId];

    setBlockedTrackIds(updated);
    if (currentUser) {
      StorageService.save(`huevify_blocked_tracks_${currentUser.id}`, updated);
      if (isSupabaseConfigured()) {
        SupabaseService.saveUserPreferences(currentUser.id, {
          blockedTracks: updated
        }).catch(e => console.warn('Supabase blocked tracks sync error:', e));
      }
    }

    if (!wasBlocked) {
      uploadedDailyMixKeyRef.current = null;
      setShuffleQueue(prev => prev.filter(t => !isTrackBlockedWith(t, blockedArtists, updated)));
      skipIfCurrentBlocked(blockedArtists, updated);
      showNotification(
        isEnLang ? 'This track will not play anymore' : 'Этот трек больше не будет включаться',
        'info'
      );
    } else {
      showNotification(
        isEnLang ? 'This track can play again' : 'Этот трек снова доступен',
        'success'
      );
    }
  };

  // Safe playback wrapper to prevent AbortError when switching tracks or toggling play
  const playAudioSafe = (audio: HTMLAudioElement) => {
    const playPromise = audio.play();
    if (playPromise !== undefined) {
      playPromise
        .then(() => {
          setIsPlaying(true);
        })
        .catch((err: any) => {
          // AbortError is thrown when a play() request is interrupted by a new load request (switching tracks)
          // or by a call to pause(). This is expected browser lifecycle behavior and should not trigger errors.
          if (err?.name === 'AbortError' || (typeof err?.message === 'string' && err.message.includes('interrupted'))) {
            return;
          }
          if (err?.name === 'NotAllowedError') {
            console.warn('Playback prevented by browser autoplay policy until user interaction:', err);
            setIsPlaying(false);
            return;
          }
          console.warn('Audio playback error:', err);
          setIsPlaying(false);
        });
    }
  };

  // --- Player Logic ---
  useEffect(() => {
    cumulativeTimeRef.current = 0;
    lastTimeRef.current = 0;
    hasCountedListenRef.current = false;
    setHasCountedListen(false);
    crossfadeTriggeredRef.current = false;
  }, [currentTrack]);

  useEffect(() => {
    const handleTimeUpdate = (audio: HTMLAudioElement, channel: 'A' | 'B') => {
      if (activeChannelRef.current !== channel) return;
      
      const now = audio.currentTime;
      setProgress(now);
      const diff = now - lastTimeRef.current;
      
      // Accumulate listen time if playing normally (not scrubbing fast)
      if (diff > 0 && diff < 1.5) {
          cumulativeTimeRef.current += diff;
      }
      lastTimeRef.current = now;

      const activeTrack = currentTrackRef.current;
      const settings = appSettingsRef.current;

      // Count play IF active listen >= 30s OR listen duration >= 50% of short track, AND hasn't counted yet
      const threshold = audio.duration && audio.duration < 30 ? Math.max(5, audio.duration * 0.5) : 30;
      if (cumulativeTimeRef.current >= threshold && !hasCountedListenRef.current && activeTrack) {
          hasCountedListenRef.current = true;
          handleListenCountRef.current(activeTrack);
      }

      // Crossfade transition trigger before track reaches end
      const isCrossfadeOn = settings.crossfadeEnabled ?? (settings.crossfade > 0);
      const crossfadeSec = isCrossfadeOn ? Math.max(0, Math.min(12, settings.crossfade)) : 0;
      if (crossfadeSec > 0 && playModeRef.current !== PlayMode.ONE && audio.duration > crossfadeSec + 1 && !crossfadeTriggeredRef.current) {
          if (now >= audio.duration - crossfadeSec) {
              crossfadeTriggeredRef.current = true;
              if (settings.autoPlay) {
                  nextTrackRef.current();
              }
          }
      }
    };

    const handleEnded = (audio: HTMLAudioElement, channel: 'A' | 'B') => {
      if (activeChannelRef.current !== channel) {
          try {
              audio.pause();
              audio.currentTime = 0;
          } catch {}
          return;
      }

      const activeTrack = currentTrackRef.current;
      if (!hasCountedListenRef.current && activeTrack) {
          hasCountedListenRef.current = true;
          handleListenCountRef.current(activeTrack);
      }
      if (playModeRef.current === PlayMode.ONE) { 
          audio.currentTime = 0; 
          cumulativeTimeRef.current = 0; 
          hasCountedListenRef.current = false;
          setHasCountedListen(false);
          playAudioSafe(audio); 
      }
      else if (appSettingsRef.current.autoPlay) { 
          if (!crossfadeTriggeredRef.current) {
              nextTrackRef.current(); 
          }
      } 
      else { 
          setIsPlaying(false); 
          audio.pause(); 
          audio.preload = 'none';
      }
    };

    const handleLoadedMetadata = (audio: HTMLAudioElement, channel: 'A' | 'B') => {
      audioRetryCountRef.current[channel] = 0;
      if (activeChannelRef.current === channel && Number.isFinite(audio.duration) && audio.duration > 0) {
          setDuration(audio.duration);
      }
    };

    const handleAudioError = (audio: HTMLAudioElement, channel: 'A' | 'B') => {
      if (activeChannelRef.current !== channel) return;
      const rawSrcAttr = audio.getAttribute('src') || '';
      if (!rawSrcAttr) return;

      const mediaErr = audio.error;
      if (mediaErr?.code === 1) {
        // MEDIA_ERR_ABORTED: expected when switching tracks or pausing mid-load
        return;
      }

      const trackSnapshot = currentTrackRef.current;
      const trackUrl = (trackSnapshot?.url || rawSrcAttr).trim();
      const canBoundedRetry =
        audioRetryCountRef.current[channel] < 1 &&
        trackUrl.startsWith('http') &&
        (mediaErr?.code === 2 || (mediaErr?.code === 4 && trackUrl.includes('filebase.io')));

      if (canBoundedRetry && trackSnapshot?.id) {
        audioRetryCountRef.current[channel] = 1;
        if (audioRetryTimerRef.current[channel] !== null) {
          clearTimeout(audioRetryTimerRef.current[channel]!);
        }
        const delayMs = mediaErr?.code === 4 ? 900 : 600;
        audioRetryTimerRef.current[channel] = window.setTimeout(() => {
          audioRetryTimerRef.current[channel] = null;
          if (activeChannelRef.current !== channel) return;
          if (currentTrackRef.current?.id !== trackSnapshot.id || !trackSnapshot.url) return;
          audio.preload = 'metadata';
          audio.src = trackSnapshot.url;
          lastNetworkAudioLoadAtRef.current = Date.now();
          playAudioSafe(audio);
        }, delayMs);
        return;
      }

      audio.preload = 'none';
      setIsPlaying(false);
      showNotification("Не удалось воспроизвести трек. Проверьте соединение или попробуйте позже.", "error");
    };

    const audioA = audioRefA.current;
    const audioB = audioRefB.current;

    const onTimeUpdateA = () => handleTimeUpdate(audioA, 'A');
    const onEndedA = () => handleEnded(audioA, 'A');
    const onMetadataA = () => handleLoadedMetadata(audioA, 'A');
    const onErrorA = () => handleAudioError(audioA, 'A');

    const onTimeUpdateB = () => handleTimeUpdate(audioB, 'B');
    const onEndedB = () => handleEnded(audioB, 'B');
    const onMetadataB = () => handleLoadedMetadata(audioB, 'B');
    const onErrorB = () => handleAudioError(audioB, 'B');

    audioA.addEventListener('timeupdate', onTimeUpdateA);
    audioA.addEventListener('ended', onEndedA);
    audioA.addEventListener('loadedmetadata', onMetadataA);
    audioA.addEventListener('error', onErrorA);

    audioB.addEventListener('timeupdate', onTimeUpdateB);
    audioB.addEventListener('ended', onEndedB);
    audioB.addEventListener('loadedmetadata', onMetadataB);
    audioB.addEventListener('error', onErrorB);

    return () => {
      clearAudioRetry();
      audioA.removeEventListener('timeupdate', onTimeUpdateA);
      audioA.removeEventListener('ended', onEndedA);
      audioA.removeEventListener('loadedmetadata', onMetadataA);
      audioA.removeEventListener('error', onErrorA);

      audioB.removeEventListener('timeupdate', onTimeUpdateB);
      audioB.removeEventListener('ended', onEndedB);
      audioB.removeEventListener('loadedmetadata', onMetadataB);
      audioB.removeEventListener('error', onErrorB);
    };
  }, []);

  const checkStreamEligibility = (trackId: string): { eligible: boolean; countInWindow: number; remaining: number } => {
    const now = new Date();
    const cycleStartMs = getLatestPublicationPoint(now).getTime();
    const history = StorageService.load<UserStreamRecord[]>('huevify_stream_history', []);
    
    const currentUserId = currentUser?.id ? `user_${currentUser.id}` : '';
    const currentDeviceId = getOrCreateDeviceId();

    // Only count streams recorded within the current 21:00 UTC+3 (18:00 UTC) chart cycle
    const streamsInCurrentCycle = history.filter(entry => {
      if (entry.trackId !== trackId) return false;
      if (entry.timestamp < cycleStartMs) return false;
      if (currentUserId && entry.userId === currentUserId) return true;
      if (currentDeviceId && entry.deviceId === currentDeviceId) return true;
      return false;
    });

    const count = streamsInCurrentCycle.length;
    return {
      eligible: count < DAILY_COUNTED_STREAMS_PER_TRACK,
      countInWindow: count,
      remaining: Math.max(0, DAILY_COUNTED_STREAMS_PER_TRACK - count)
    };
  };

  const recordStreamHistory = (trackId: string) => {
    const now = getGlobalNowMs();
    const history = StorageService.load<UserStreamRecord[]>('huevify_stream_history', []);
    const currentUserId = currentUser?.id ? `user_${currentUser.id}` : '';
    const currentDeviceId = getOrCreateDeviceId();

    // Prune entries older than 7 days to maintain clean storage
    const pruned = history.filter(entry => now - entry.timestamp <= 7 * 24 * 60 * 60 * 1000);
    pruned.push({
      trackId,
      userId: currentUserId,
      deviceId: currentDeviceId,
      timestamp: now
    });
    StorageService.save('huevify_stream_history', pruned);

    if (currentUser) {
      const cacheKey = `huevify_listening_history_${currentUser.id}`;
      setListeningHistoryUserId(currentUser.id);
      setListeningHistory(previous => {
        const updated = [{ trackId, timestamp: now }, ...previous]
          .filter(entry => now - entry.timestamp <= 3 * 365 * 24 * 60 * 60 * 1000)
          .slice(0, 5000);
        StorageService.save(cacheKey, updated);
        return updated;
      });
    }
  };

  const getTrackStreamInfo = (trackId: string) => {
    const info = checkStreamEligibility(trackId);
    return {
      streamedToday: info.countInWindow,
      dailyLimit: DAILY_COUNTED_STREAMS_PER_TRACK,
      remaining: info.remaining
    };
  };

  const handleListenCount = (track: Track) => {
    if (!track) return;

    // Global Rate-Limit: max 1 valid stream per 60 seconds per user/device across all tracks
    const now = Date.now();
    const lastGlobalStreamTime = StorageService.load<number>('huevify_last_global_stream_time', 0);
    if (now - lastGlobalStreamTime < 60000) {
      console.info(`[Stream Filter] Global rate limit active (max 1 stream per 60s). Track "${track.title}" stream ignored.`);
      return;
    }

    setHasCountedListen(true);

    // Stream filtering: max 20 eligible streams per track from user/device in current 21:00 UTC+3 cycle
    const { eligible, countInWindow } = checkStreamEligibility(track.id);
    if (!eligible) {
      console.info(`[Stream Filter] Track "${track.title}" (${track.id}) stream filtered: cycle limit (${countInWindow}/${DAILY_COUNTED_STREAMS_PER_TRACK}) reached. Public plays not incremented.`);
      return;
    }

    // Save timestamp of successful global stream
    StorageService.save('huevify_last_global_stream_time', now);

    // Record verified stream in local anti-farming history
    recordStreamHistory(track.id);

    // Check if current user is approved AND has no active stream restriction
    const activeRest = myActiveRestrictionRef.current;
    const isActivelyRestricted = Boolean(
      activeRest &&
      activeRest.isActive &&
      new Date(activeRest.restrictedUntil).getTime() > getGlobalNowMs()
    );
    const isApprovedUser = myUserVerificationRef.current?.status === 'APPROVED';
    const shouldLogZero = !currentUser || !isApprovedUser || isActivelyRestricted;

    // Random plays multiplier: 1 listen = +100..10000 plays (0 when unverified or restricted)
    const addedPlays = shouldLogZero ? 0 : (Math.floor(Math.random() * (10000 - 100 + 1)) + 100);
    const currentBasePlays = track.plays || 0;

    if (isSupabaseConfigured()) {
        const effectiveUserId = currentUser?.id ? `user_${currentUser.id}` : getOrCreateDeviceId();
        const targetHueq = track.hueq ? track.hueq.trim().toUpperCase() : null;
        SupabaseService.recordPlayLog(track.id, effectiveUserId, addedPlays, currentBasePlays, shouldLogZero)
          .then((updatedPlays) => {
            if (shouldLogZero) return; // Do not increment public track plays or charts
            if (typeof updatedPlays !== 'number' || !Number.isFinite(updatedPlays)) return;
            const storedPlays = StorageService.load<Record<string, number>>('huevify_plays', {});
            const nextStored = { ...storedPlays };
            setTracks(prev => {
              const updated = prev.map(t => {
                const isMatch = t.id === track.id || Boolean(targetHueq && t.hueq && t.hueq.trim().toUpperCase() === targetHueq);
                if (!isMatch) return t;
                const finalPlays = Math.max(t.plays || 0, updatedPlays);
                nextStored[t.id] = finalPlays;
                return { ...t, plays: finalPlays, playsConfirmed: true };
              });
              StorageService.save('huevify_plays', nextStored);
              notifySync('TRACKS_UPDATE');
              return updated;
            });
            setMonthlyTrackPlays(previous => {
              const updated = {
                ...previous,
                [track.id]: (previous[track.id] || 0) + addedPlays
              };
              const cached = StorageService.load<CachedMonthlyTrackPlays | null>(MONTHLY_PLAY_CACHE_KEY, null);
              StorageService.save(MONTHLY_PLAY_CACHE_KEY, {
                cachedAt: cached?.cachedAt || 0,
                plays: updated
              } satisfies CachedMonthlyTrackPlays);
              return updated;
            });
          })
          .catch(e => console.warn('Record play log error:', e));
        return;
    }

    // Offline / no-Supabase local fallback
    const targetHueq = track.hueq ? track.hueq.trim().toUpperCase() : null;

    if (!shouldLogZero) {
      setTracks(prev => {
          const updated = prev.map(t => {
              const isMatch = t.id === track.id || Boolean(targetHueq && t.hueq && t.hueq.trim().toUpperCase() === targetHueq);
              return isMatch ? { ...t, plays: (t.plays || 0) + addedPlays } : t;
          });
          const playCounts = updated.reduce((acc, t) => ({ ...acc, [t.id]: t.plays }), {});
          StorageService.save('huevify_plays', playCounts);
          notifySync('TRACKS_UPDATE');
          return updated;
      });
    }

    const localLogs = StorageService.load<Array<{ trackId: string; plays: number; timestamp: number }>>('huevify_play_logs', []);
    localLogs.push({ trackId: track.id, plays: addedPlays, timestamp: Date.now() });
    const cutoff = getMonthlyPlayWindowStart(Date.now());
    StorageService.save(
      'huevify_play_logs',
      localLogs.filter(log => log.timestamp >= cutoff && !isTrackPlayLogOutage(log.timestamp))
    );
    setMonthlyTrackPlays(previous => {
      const updated = {
        ...previous,
        [track.id]: (previous[track.id] || 0) + addedPlays
      };
      const cached = StorageService.load<CachedMonthlyTrackPlays | null>(MONTHLY_PLAY_CACHE_KEY, null);
      StorageService.save(MONTHLY_PLAY_CACHE_KEY, {
        cachedAt: cached?.cachedAt || 0,
        plays: updated
      } satisfies CachedMonthlyTrackPlays);
      return updated;
    });
  };

  const getViewQueue = (): Track[] => {
      let q: Track[] = [];
      if (view.type === 'PLAYLIST') {
          const id = (view as any).id;
          if (id === 'history') {
              q = recentlyPlayed;
          } else if (id === 'daily_mix') {
              q = dailyMix;
          } else {
              const edPl = editorialPlaylists.find(p => p.id === id);
              if (edPl) {
                  q = (edPl.trackIds || []).map(tid => tracks.find(t => t.id === tid)).filter((t): t is Track => !!t);
              } else {
                  const currentLikedId = currentUser ? `liked_${currentUser.id}` : 'liked';
                  let pl = playlists.find(p => p.id === id || (id.startsWith('liked') && (p.id === currentLikedId || p.ownerId === currentUser?.id)));
                  if (!pl && (id === 'liked' || id.startsWith('liked'))) {
                      pl = playlists.find(p => p.id === 'liked');
                  }
                  if (pl) {
                      q = (pl.tracks || []).map(tid => tracks.find(t => t.id === tid)).filter((t): t is Track => !!t);
                  }
              }
          }
      } else if (view.type === 'ALBUM') {
          const id = (view as any).id;
          const alb = albums.find(a => a.id === id);
          if (alb) {
              q = (alb.trackIds || []).map((tid: string) => tracks.find((t: Track) => t.id === tid)).filter((t): t is Track => !!t);
          }
      } else if (view.type === 'ARTIST' || (view as any).type === 'ARTIST_DISCOGRAPHY') {
          const name = (view as any).id || (view as any).name;
          q = tracks.filter(t => t.artist === name || (t.mainArtists && t.mainArtists.includes(name)));
      } else if (view.type === 'CHARTS') {
          q = dailyChart.map(ct => tracks.find(t => t.id === ct.id)).filter((t): t is Track => !!t);
      } else if (view.type === 'WEEKLY_CHARTS') {
          q = weeklyChart.map(ct => tracks.find(t => t.id === ct.id)).filter((t): t is Track => !!t);
      }
      return q.length > 0 ? q : tracks;
  };

  const getQueue = (): Track[] => {
      let q = currentQueue.length > 0 ? currentQueue : getViewQueue();
      if (!appSettings.allowExplicitContent) {
          q = q.filter(t => !t.explicit);
      }
      return q.filter(t => tracks.some(live => live.id === t.id));
  };

  const recordRecentContext = (type: 'ALBUM' | 'PLAYLIST', id?: string) => {
    if (!currentUser || !id) return;
    if (type === 'PLAYLIST' && (id === 'history' || id === 'daily_mix' || id === 'liked' || id.startsWith('liked_'))) {
      return;
    }
    if (type === 'ALBUM') {
      const alb = albums.find(a => a.id === id);
      if (!alb || alb.isUpcoming || alb.isAnnouncement) return;
    } else {
      const edPl = editorialPlaylists.find(p => p.id === id);
      const pl = playlists.find(p => p.id === id);
      if (!edPl && (!pl || pl.id === 'liked' || pl.id.startsWith('liked_'))) return;
    }
    setRecentContexts(prev => {
      const filtered = prev.filter(item => !(item.type === type && item.id === id));
      const updated = [{ type, id, timestamp: Date.now() }, ...filtered].slice(0, 6);
      StorageService.save(`huevify_recent_contexts_${currentUser.id}`, updated);
      return updated;
    });
  };

  const playTrack = (track: Track, newQueue?: Track[], contextAlbumId?: string, contextPlaylistId?: string) => {
    if (!track) return;
    // 1. Check if track is Explicit and allowed
    if (track.explicit && !appSettings.allowExplicitContent) {
        showNotification(t('allowExplicit'), "error");
        return;
    }

    // 1b. Check if track or artist is blocked by the user
    if (isTrackBlocked(track)) {
        const isEnLang = appSettings.language === 'English';
        showNotification(
          isEnLang ? 'This track or artist is blocked' : 'Этот трек или артист заблокирован',
          'info'
        );
        return;
    }

    // 2. Check if track is actually live (Deleted tracks check)
    const isLive = tracks.find(t => t.id === track.id);
    if (!isLive) {
        showNotification("This track is no longer available.", "error");
        return;
    }

    // Resolve context album for playback (only when playing in an album release context)
    let chosenAlbumId: string | null = null;
    if (contextAlbumId) {
        const matching = albums.find(a => a.id === contextAlbumId && a.trackIds && a.trackIds.includes(track.id));
        if (matching) chosenAlbumId = matching.id;
    }
    if (!chosenAlbumId && view.type === 'ALBUM') {
        const matching = albums.find(a => a.id === (view as any).id && a.trackIds && a.trackIds.includes(track.id));
        if (matching) chosenAlbumId = matching.id;
    }
    if (!chosenAlbumId && newQueue && newQueue.length > 0 && !contextPlaylistId) {
        const matchingAlbum = albums.find(a => 
            a.trackIds && 
            a.trackIds.length === newQueue.length && 
            a.trackIds.every(id => newQueue.some(q => q.id === id)) &&
            a.trackIds.includes(track.id)
        );
        if (matchingAlbum) chosenAlbumId = matchingAlbum.id;
    }

    if (contextPlaylistId) {
      recordRecentContext('PLAYLIST', contextPlaylistId);
    } else if (chosenAlbumId) {
      recordRecentContext('ALBUM', chosenAlbumId);
    } else if (view.type === 'PLAYLIST') {
      const activePid = (view as any).id;
      const matchingPl = playlists.find(p => p.id === activePid);
      if (matchingPl && matchingPl.tracks.includes(track.id)) {
        recordRecentContext('PLAYLIST', matchingPl.id);
      }
    }

    // When playing in a mixed playlist, charts, or user playlist, chosenAlbumId is null
    setActivePlaybackAlbumId(chosenAlbumId);

    // Check if track is being played within the same active playlist/queue context
    const isSamePlaylistContext = Boolean(
      (currentQueue.length > 0 && currentQueue.some(t => t.id === track.id)) ||
      (newQueue && newQueue.length > 0 && currentQueue.length === newQueue.length && newQueue.every((t, i) => t.id === currentQueue[i]?.id))
    );

    // Set or preserve active playback queue
    let effectiveQueue = newQueue && newQueue.length > 0 ? newQueue : currentQueue;
    if (newQueue && newQueue.length > 0) {
        setCurrentQueue(newQueue);
    } else {
        if (!currentQueue.some(t => t.id === track.id)) {
            const contextQueue = getViewQueue();
            if (contextQueue.some(t => t.id === track.id)) {
                setCurrentQueue(contextQueue);
                effectiveQueue = contextQueue;
            } else {
                setCurrentQueue(tracks);
                effectiveQueue = tracks;
            }
        }
    }

    if (isShuffle) {
      if (isSamePlaylistContext && shuffleQueue.length > 0) {
        updateShuffleQueueOnTrackChange(track, effectiveQueue);
      } else {
        const shuffledFromPlaylist = buildShuffleQueue(track, effectiveQueue);
        setShuffleQueue(shuffledFromPlaylist);
      }
    }

    // Save to User Specific Recent
    if (currentUser) {
        setRecentlyPlayed(prev => {
            const filtered = prev.filter(t => t.id !== track.id);
            const newHistory = [track, ...filtered].slice(0, 10);
            const historyToSave = newHistory.map(t => ({
                ...t,
                url: t.url && t.url.startsWith('data:') ? '' : t.url
            }));
            StorageService.save(`huevify_recent_${currentUser.id}`, historyToSave);
            return newHistory;
        });
    }

    // Record the user's very first track played in 2027 (in their local timezone)
    if (new Date().getFullYear() >= 2027 && !firstTrack2027) {
      const storageKey = `huevify_first_track_2027_${currentUser?.id || 'guest'}`;
      const existing = StorageService.load<FirstTrack2027Record | null>(storageKey, null);
      if (!existing) {
        const record: FirstTrack2027Record = {
          trackId: track.id,
          title: track.title,
          artist: Array.from(new Set([track.artist, ...(track.mainArtists || [])])).join(', '),
          album: track.album || '',
          cover: getTrackCover(track) || track.cover || '',
          playedAt: new Date().toISOString(),
          opened: false,
        };
        StorageService.save(storageKey, record);
        setFirstTrack2027(record);
      }
    }
    
    const normalizeAudioUrl = (url?: string | null): string => {
      if (!url) return '';
      const trimmed = url.trim();
      if (!trimmed) return '';
      if (typeof window === 'undefined') return trimmed;
      try {
        return new URL(trimmed, window.location.href).href;
      } catch {
        return trimmed;
      }
    };

    const getChannelAudioSrc = (audio: HTMLAudioElement): string => {
      return normalizeAudioUrl(audio.currentSrc || audio.getAttribute('src') || audio.src);
    };

    const isChannelReusableForUrl = (audio: HTMLAudioElement, targetUrl: string): boolean => {
      if (!targetUrl || audio.error) return false;
      const existingSrc = getChannelAudioSrc(audio);
      if (!existingSrc || existingSrc !== targetUrl) return false;
      // readyState >= 1 (HAVE_METADATA+) or networkState === 2 (NETWORK_LOADING)
      return audio.readyState >= 1 || audio.networkState === 2;
    };

    const assignTrackSrcIfNeeded = (audio: HTMLAudioElement, rawUrl: string, channel: 'A' | 'B'): boolean => {
      const targetUrl = normalizeAudioUrl(rawUrl);
      if (!targetUrl) return false;
      clearAudioRetry(channel);
      if (isChannelReusableForUrl(audio, targetUrl)) {
        audio.preload = 'metadata';
        return false; // Already loaded or loading in-place; do NOT reassign src or call load()
      }
      audio.preload = 'metadata';
      audio.src = rawUrl;
      lastNetworkAudioLoadAtRef.current = Date.now();
      return true;
    };

    const activeAudio = getActiveAudio();
    if (currentTrack?.id === track.id) { 
      togglePlay(); 
      return; 
    }
    
    // Clear any pending rapid-skip load timer
    if (pendingTrackLoadTimerRef.current) {
      clearTimeout(pendingTrackLoadTimerRef.current);
      pendingTrackLoadTimerRef.current = null;
    }

    // New Track Logic (update UI state immediately)
    setCurrentTrack(track);
    setProgress(0);
    setDuration(track.duration || 0);
    setHasCountedListen(false); // Reset listen count for new track
    hasCountedListenRef.current = false;
    cumulativeTimeRef.current = 0; // Reset time accumulator
    crossfadeTriggeredRef.current = false;
    
    const isCrossfadeOn = appSettings.crossfadeEnabled ?? (appSettings.crossfade > 0);
    const crossfadeSec = isCrossfadeOn ? Math.max(0, Math.min(12, appSettings.crossfade)) : 0;
    const targetVol = toAudioVolume(volume);

    // Stop previous crossfade interval if any
    if (crossfadeIntervalRef.current) {
      clearInterval(crossfadeIntervalRef.current);
      crossfadeIntervalRef.current = null;
    }

    const startAudioPlayback = (targetTrack: Track, allowCrossfade: boolean) => {
      if (!targetTrack.url) {
        setIsPlaying(false);
        return;
      }

      const normalizedTargetUrl = normalizeAudioUrl(targetTrack.url);
      const currentActiveChannel = activeChannelRef.current;
      const curActiveAudio = currentActiveChannel === 'A' ? audioRefA.current : audioRefB.current;
      const curInactiveAudio = currentActiveChannel === 'A' ? audioRefB.current : audioRefA.current;

      // Crossfade playback between dual channels
      if (allowCrossfade && crossfadeSec > 0 && curActiveAudio.src && !curActiveAudio.paused) {
        const outgoingAudio = curActiveAudio;
        const nextChannel: 'A' | 'B' = currentActiveChannel === 'A' ? 'B' : 'A';
        activeChannelRef.current = nextChannel;
        const incomingAudio = nextChannel === 'A' ? audioRefA.current : audioRefB.current;

        assignTrackSrcIfNeeded(incomingAudio, targetTrack.url, nextChannel);
        try {
          incomingAudio.currentTime = 0;
        } catch {}
        incomingAudio.volume = 0;
        playAudioSafe(incomingAudio);

        const initialOutVol = outgoingAudio.volume > 0 ? outgoingAudio.volume : targetVol;
        const fadeDurationMs = crossfadeSec * 1000;
        const startTime = Date.now();

        crossfadeIntervalRef.current = window.setInterval(() => {
          const elapsed = Date.now() - startTime;
          const progressRatio = Math.min(1, elapsed / fadeDurationMs);

          try {
            outgoingAudio.volume = Math.max(0, initialOutVol * (1 - progressRatio));
            incomingAudio.volume = Math.min(targetVol, targetVol * progressRatio);
          } catch {}

          if (progressRatio >= 1) {
            if (crossfadeIntervalRef.current) {
              clearInterval(crossfadeIntervalRef.current);
              crossfadeIntervalRef.current = null;
            }
            try {
              outgoingAudio.pause();
              outgoingAudio.preload = 'none';
              outgoingAudio.currentTime = 0;
              // Keep outgoingAudio.src intact so skipping back/replaying uses in-memory buffer
              incomingAudio.volume = targetVol;
            } catch {}
          }
        }, 25);
        return;
      }

      // 1) Active channel already holds this exact URL (e.g., replay after stop/end or duplicate entry)
      if (isChannelReusableForUrl(curActiveAudio, normalizedTargetUrl)) {
        clearAudioRetry(currentActiveChannel);
        try {
          curInactiveAudio.pause();
          curInactiveAudio.preload = 'none';
          curInactiveAudio.currentTime = 0;
        } catch {}
        curActiveAudio.preload = 'metadata';
        curActiveAudio.volume = targetVol;
        try {
          curActiveAudio.currentTime = 0;
        } catch {}
        if (Number.isFinite(curActiveAudio.duration) && curActiveAudio.duration > 0) {
          setDuration(curActiveAudio.duration);
        }
        playAudioSafe(curActiveAudio);
        return;
      }

      // 2) Inactive channel already holds this exact URL (e.g., Track A -> Track B -> back to Track A!)
      if (isChannelReusableForUrl(curInactiveAudio, normalizedTargetUrl)) {
        const nextChannel: 'A' | 'B' = currentActiveChannel === 'A' ? 'B' : 'A';
        clearAudioRetry(nextChannel);
        try {
          curActiveAudio.pause();
          curActiveAudio.preload = 'none';
          curActiveAudio.currentTime = 0;
        } catch {}
        activeChannelRef.current = nextChannel;
        curInactiveAudio.preload = 'metadata';
        curInactiveAudio.volume = targetVol;
        try {
          curInactiveAudio.currentTime = 0;
        } catch {}
        if (Number.isFinite(curInactiveAudio.duration) && curInactiveAudio.duration > 0) {
          setDuration(curInactiveAudio.duration);
        }
        playAudioSafe(curInactiveAudio);
        return;
      }

      // 3) New URL: if active channel holds a loaded track, preserve it in the inactive slot and load on the other channel
      const shouldSwapChannelsToPreserveBuffer = curActiveAudio.readyState >= 1 && !curActiveAudio.error;
      let targetChannel: 'A' | 'B' = currentActiveChannel;
      let targetAudio = curActiveAudio;
      if (shouldSwapChannelsToPreserveBuffer) {
        try {
          curActiveAudio.pause();
          curActiveAudio.preload = 'none';
          curActiveAudio.currentTime = 0;
        } catch {}
        targetChannel = currentActiveChannel === 'A' ? 'B' : 'A';
        activeChannelRef.current = targetChannel;
        targetAudio = targetChannel === 'A' ? audioRefA.current : audioRefB.current;
      } else {
        try {
          curInactiveAudio.pause();
          curInactiveAudio.preload = 'none';
        } catch {}
      }

      try {
        targetAudio.pause();
      } catch {}

      assignTrackSrcIfNeeded(targetAudio, targetTrack.url, targetChannel);
      targetAudio.volume = targetVol;
      try {
        targetAudio.currentTime = 0;
      } catch {}
      playAudioSafe(targetAudio);
    };

    const normalizedNextUrl = normalizeAudioUrl(track.url);
    const alreadyBufferedInMemory =
      isChannelReusableForUrl(activeAudio, normalizedNextUrl) ||
      isChannelReusableForUrl(getInactiveAudio(), normalizedNextUrl);

    const msSinceLastLoad = Date.now() - lastNetworkAudioLoadAtRef.current;
    // Debounce rapid consecutive skips (<350ms apart) so skipped tracks don't fire aborted Range 0- requests
    if (!alreadyBufferedInMemory && msSinceLastLoad < 350 && !(isPlaying && crossfadeSec > 0)) {
      clearAudioRetry();
      try {
        audioRefA.current.pause();
        audioRefA.current.preload = 'none';
        audioRefB.current.pause();
        audioRefB.current.preload = 'none';
      } catch {}
      setIsPlaying(true);
      pendingTrackLoadTimerRef.current = window.setTimeout(() => {
        pendingTrackLoadTimerRef.current = null;
        startAudioPlayback(track, false);
      }, 180);
      return;
    }

    startAudioPlayback(track, isPlaying);
  };

  const togglePlay = () => {
    const activeChannel = activeChannelRef.current;
    const activeAudio = getActiveAudio();
    if (pendingTrackLoadTimerRef.current) {
      clearTimeout(pendingTrackLoadTimerRef.current);
      pendingTrackLoadTimerRef.current = null;
      if (isPlaying) {
        audioRefA.current.pause();
        audioRefA.current.preload = 'none';
        audioRefB.current.pause();
        audioRefB.current.preload = 'none';
        setIsPlaying(false);
        return;
      }
    }

    if (activeAudio.paused) {
      activeAudio.preload = 'metadata';
      if (currentTrack?.url) {
        const expectedSrc = (() => {
          try { return new URL(currentTrack.url.trim(), window.location.href).href; } catch { return currentTrack.url.trim(); }
        })();
        const currentSrc = (() => {
          const raw = activeAudio.currentSrc || activeAudio.getAttribute('src') || activeAudio.src;
          if (!raw) return '';
          try { return new URL(raw.trim(), window.location.href).href; } catch { return raw.trim(); }
        })();
        if (currentSrc !== expectedSrc || Boolean(activeAudio.error)) {
          clearAudioRetry(activeChannel);
          activeAudio.src = currentTrack.url;
          activeAudio.volume = toAudioVolume(volume);
          try { activeAudio.currentTime = 0; } catch {}
          lastNetworkAudioLoadAtRef.current = Date.now();
        } else if (activeAudio.ended) {
          try { activeAudio.currentTime = 0; } catch {}
        }
      }
      playAudioSafe(activeAudio); 
    } else { 
      if (crossfadeIntervalRef.current) {
        clearInterval(crossfadeIntervalRef.current);
        crossfadeIntervalRef.current = null;
      }
      clearAudioRetry();
      audioRefA.current.pause();
      audioRefA.current.preload = 'none';
      audioRefB.current.pause();
      audioRefB.current.preload = 'none';
      setIsPlaying(false); 
    }
  };
  const setVolume = (vol: number) => { 
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped); 
    const audVol = toAudioVolume(clamped);
    if (!crossfadeIntervalRef.current) {
      getActiveAudio().volume = audVol;
    }
    StorageService.save('huevify_volume', clamped);
  };
  const seek = (time: number) => { 
    if (crossfadeIntervalRef.current) {
      clearInterval(crossfadeIntervalRef.current);
      crossfadeIntervalRef.current = null;
      const inactiveAudio = getInactiveAudio();
      try {
        inactiveAudio.pause();
        inactiveAudio.currentTime = 0;
      } catch {}
      getActiveAudio().volume = toAudioVolume(volume);
    }
    const activeAudio = getActiveAudio();
    activeAudio.currentTime = time; 
    lastTimeRef.current = time; 
    setProgress(time);
    crossfadeTriggeredRef.current = false;
  };

  const getPlaybackSnapshot = useCallback(() => {
    const activeAudio = getActiveAudio();
    const cur = Number.isFinite(activeAudio.currentTime) ? activeAudio.currentTime : 0;
    const dur = Number.isFinite(activeAudio.duration) && activeAudio.duration > 0 ? activeAudio.duration : 0;
    const rate = Number.isFinite(activeAudio.playbackRate) && activeAudio.playbackRate > 0 ? activeAudio.playbackRate : 1;
    const readyState = Number.isFinite(activeAudio.readyState) ? activeAudio.readyState : 0;
    return {
      currentTime: cur,
      duration: dur,
      paused: activeAudio.paused,
      playbackRate: rate,
      readyState,
    };
  }, []);
  
  const getNextAlbumContext = (targetTrack: Track): string | undefined => {
    if (!activePlaybackAlbumId) return undefined;
    const album = albums.find(a => a.id === activePlaybackAlbumId && a.trackIds && a.trackIds.includes(targetTrack.id));
    return album ? activePlaybackAlbumId : undefined;
  };

  const buildShuffleQueue = (startTrack?: Track | null, sourceQueue?: Track[]): Track[] => {
    // Strictly use the tracks from the active playlist / album queue
    let pool = sourceQueue && sourceQueue.length > 0 ? sourceQueue : getQueue();
    pool = pool.filter(t => !t.isUnreleased && Boolean(t.url) && !isTrackBlocked(t));
    if (!appSettings.allowExplicitContent) {
      pool = pool.filter(t => !t.explicit);
    }
    const currentId = startTrack?.id || currentTrack?.id;
    if (currentId) {
      pool = pool.filter(t => t.id !== currentId);
    }
    if (pool.length === 0) return [];
    
    // Fisher-Yates shuffle strictly within playlist tracks
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled.slice(0, 25);
  };

  const updateShuffleQueueOnTrackChange = (playedTrack: Track, targetPlaylistQueue: Track[]) => {
    setShuffleQueue(prevQueue => {
      if (prevQueue.length === 0) {
        return buildShuffleQueue(playedTrack, targetPlaylistQueue);
      }

      // Remove the played track from the active shuffle queue
      const remaining = prevQueue.filter(t => t.id !== playedTrack.id);

      // Find tracks from playlist that are NOT in remaining and NOT playedTrack
      const existingIds = new Set(remaining.map(t => t.id));
      existingIds.add(playedTrack.id);

      const missingInQueue = targetPlaylistQueue.filter(t => 
        !t.isUnreleased && 
        Boolean(t.url) && 
        !isTrackBlocked(t) &&
        !existingIds.has(t.id) &&
        (appSettings.allowExplicitContent || !t.explicit)
      );

      if (missingInQueue.length === 0) {
        return remaining;
      }

      // Shuffle missing tracks before appending to the tail end
      const shuffledMissing = [...missingInQueue];
      for (let i = shuffledMissing.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffledMissing[i], shuffledMissing[j]] = [shuffledMissing[j], shuffledMissing[i]];
      }

      // Append strictly to the END of the queue
      return [...remaining, ...shuffledMissing].slice(0, 25);
    });
  };

  const reshuffleQueue = () => {
    const playlistQueue = currentQueue.length > 0 ? currentQueue : getViewQueue();
    const newShuffled = buildShuffleQueue(currentTrack, playlistQueue);
    setShuffleQueue(newShuffled);
    setIsShuffle(true);
    const count = newShuffled.length;
    showNotification(`Перемешано треков в плейлисте: ${count}`, "info");
  };

  const getUpcomingTracks = (): Track[] => {
    if (isShuffle) {
      if (shuffleQueue.length === 0 && currentTrack) {
        const playlistQueue = currentQueue.length > 0 ? currentQueue : getViewQueue();
        const initial = buildShuffleQueue(currentTrack, playlistQueue);
        setShuffleQueue(initial);
        return initial;
      }
      return shuffleQueue;
    }
    const queue = getQueue();
    if (!currentTrack) return queue;
    const currentIdx = queue.findIndex(t => t.id === currentTrack.id);
    if (currentIdx === -1) return queue;
    return queue.slice(currentIdx + 1);
  };

  const removeFromQueue = (trackId: string) => {
    if (isShuffle) {
      setShuffleQueue(prev => prev.filter(t => t.id !== trackId));
    } else {
      setCurrentQueue(prev => prev.filter(t => t.id !== trackId));
    }
  };

  const clearQueue = () => {
    if (isShuffle) {
      setShuffleQueue([]);
    } else {
      setCurrentQueue(currentTrack ? [currentTrack] : []);
    }
  };

  const nextTrack = () => {
    if (isShuffle) {
      let activeShuffled = shuffleQueue.filter(t => !isTrackBlocked(t));
      const playlistQueue = currentQueue.length > 0 ? currentQueue : getViewQueue();
      if (activeShuffled.length === 0) {
        activeShuffled = buildShuffleQueue(currentTrack, playlistQueue);
      }
      if (activeShuffled.length > 0) {
        const nextTrk = activeShuffled[0];
        const remaining = activeShuffled.slice(1);
        if (remaining.length === 0 && playMode === PlayMode.CONTEXT) {
          const refilled = buildShuffleQueue(nextTrk, playlistQueue);
          setShuffleQueue(refilled);
        } else {
          setShuffleQueue(remaining);
        }
        playTrack(nextTrk, playlistQueue, getNextAlbumContext(nextTrk));
        return;
      }
    }

    const queue = getQueue();
    if (queue.length === 0) {
        setIsPlaying(false);
        getActiveAudio().pause();
        return;
    }
    const idx = queue.findIndex(t => t.id === currentTrack?.id);
    if (idx !== -1) {
        for (let step = 1; step < queue.length; step++) {
            const targetIdx = idx + step;
            if (targetIdx >= queue.length) {
                if (playMode !== PlayMode.CONTEXT) break;
                const wrappedTrk = queue[targetIdx % queue.length];
                if (!isTrackBlocked(wrappedTrk) && !wrappedTrk.isUnreleased && Boolean(wrappedTrk.url)) {
                    playTrack(wrappedTrk, queue, getNextAlbumContext(wrappedTrk));
                    return;
                }
            } else {
                const candidate = queue[targetIdx];
                if (!isTrackBlocked(candidate) && !candidate.isUnreleased && Boolean(candidate.url)) {
                    playTrack(candidate, queue, getNextAlbumContext(candidate));
                    return;
                }
            }
        }
    } else {
        const firstUnblocked = queue.find(t => !isTrackBlocked(t) && !t.isUnreleased && Boolean(t.url));
        if (firstUnblocked) {
            playTrack(firstUnblocked, queue, getNextAlbumContext(firstUnblocked));
            return;
        }
    }
    setIsPlaying(false);
    const activeAudio = getActiveAudio();
    activeAudio.pause();
    activeAudio.currentTime = 0;
  };
  handleListenCountRef.current = handleListenCount;
  nextTrackRef.current = nextTrack;

  const playNext = (trackToQueue: Track) => {
    if (isTrackBlocked(trackToQueue)) {
      const isEnLang = appSettings.language === 'English';
      showNotification(
        isEnLang ? 'This track or artist is blocked' : 'Этот трек или артист заблокирован',
        'info'
      );
      return;
    }
    if (isShuffle) {
      setShuffleQueue(prev => [trackToQueue, ...prev.filter(t => t.id !== trackToQueue.id)]);
      return;
    }
    const queue = getQueue();
    const currentIdx = queue.findIndex(t => t.id === currentTrack?.id);
    const newQueue = [...queue];
    if (currentIdx !== -1) {
      newQueue.splice(currentIdx + 1, 0, trackToQueue);
    } else {
      newQueue.unshift(trackToQueue);
    }
    setCurrentQueue(newQueue);
  };
  const prevTrack = () => {
    const activeAudio = getActiveAudio();
    if (activeAudio.currentTime > 3) { 
        activeAudio.currentTime = 0; 
        lastTimeRef.current = 0; 
        return; 
    }
    const queue = getQueue();
    if (queue.length === 0) return;
    const idx = queue.findIndex(t => t.id === currentTrack?.id);
    if (idx !== -1) {
        for (let step = 1; step < queue.length; step++) {
            const targetIdx = (idx - step + queue.length) % queue.length;
            const candidate = queue[targetIdx];
            if (!isTrackBlocked(candidate) && !candidate.isUnreleased && Boolean(candidate.url)) {
                playTrack(candidate, queue, getNextAlbumContext(candidate));
                return;
            }
        }
    } else {
        for (let i = queue.length - 1; i >= 0; i--) {
            if (!isTrackBlocked(queue[i]) && !queue[i].isUnreleased && Boolean(queue[i].url)) {
                playTrack(queue[i], queue, getNextAlbumContext(queue[i]));
                return;
            }
        }
    }
  };

  const mediaSessionActionsRef = useRef({ nextTrack, prevTrack, seek, togglePlay });
  mediaSessionActionsRef.current = { nextTrack, prevTrack, seek, togglePlay };

  useEffect(() => {
    if (typeof navigator === 'undefined' || typeof window === 'undefined') return;

    try {
      if (!('mediaSession' in navigator) || typeof window.MediaMetadata !== 'function') return;

      const mediaSession = navigator.mediaSession;
      if (!currentTrack) {
        mediaSession.metadata = null;
        mediaSession.playbackState = 'none';
        return;
      }

      const cover = getTrackCover(currentTrack, activePlaybackAlbumId || undefined);
      let artwork: MediaImage[] = [];
      if (cover) {
        artwork = [{ src: new URL(cover, window.location.href).href }];
      }

      const mainArtists = Array.from(new Set(
        [currentTrack.artist, ...(currentTrack.mainArtists || [])]
        .filter((artist): artist is string => typeof artist === 'string')
        .map(artist => artist.trim())
        .filter(Boolean)
      ));
      const feat = typeof currentTrack.feat === 'string' ? currentTrack.feat.trim() : '';
      const artist = [
        mainArtists.join(', '),
        feat ? `feat. ${feat}` : ''
      ].filter(Boolean).join(' ');

      mediaSession.metadata = new window.MediaMetadata({
        title: currentTrack.title || 'Huevify',
        artist,
        album: currentTrack.album || '',
        artwork
      });
      mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    } catch (error) {
      console.warn('Media Session metadata is unavailable:', error);
    }
  }, [currentTrack, activePlaybackAlbumId, isPlaying, albums, appSettings.albumCoverIndexes]);

  useEffect(() => {
    if (typeof navigator === 'undefined') return;

    let mediaSession: MediaSession;
    try {
      if (!('mediaSession' in navigator)) return;
      mediaSession = navigator.mediaSession;
    } catch (error) {
      console.warn('Media Session controls are unavailable:', error);
      return;
    }

    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
      ['play', () => {
        if (getActiveAudio().paused) mediaSessionActionsRef.current.togglePlay();
      }],
      ['pause', () => {
        if (!getActiveAudio().paused) mediaSessionActionsRef.current.togglePlay();
      }],
      ['previoustrack', () => mediaSessionActionsRef.current.prevTrack()],
      ['nexttrack', () => mediaSessionActionsRef.current.nextTrack()],
      ['seekto', details => {
        if (typeof details.seekTime === 'number') mediaSessionActionsRef.current.seek(details.seekTime);
      }]
    ];

    handlers.forEach(([action, handler]) => {
      try {
        mediaSession.setActionHandler(action, handler);
      } catch {
        // Browsers may expose Media Session without supporting every action.
      }
    });

    return () => {
      handlers.forEach(([action]) => {
        try {
          mediaSession.setActionHandler(action, null);
        } catch {
          // Ignore unsupported actions when removing handlers.
        }
      });
    };
  }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !currentTrack || !Number.isFinite(duration) || duration <= 0) return;

    try {
      if (!('mediaSession' in navigator)) return;
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: getActiveAudio().playbackRate,
        position: Math.min(progress, duration)
      });
    } catch {
      // Position state is optional and may be unavailable in some browsers.
    }
  }, [currentTrack, progress, duration, isPlaying]);

  const toggleRepeat = () => {
    if (playMode === PlayMode.OFF) setPlayMode(PlayMode.CONTEXT);
    else if (playMode === PlayMode.CONTEXT) setPlayMode(PlayMode.ONE);
    else setPlayMode(PlayMode.OFF);
  };
  const toggleShuffle = () => {
    setIsShuffle(prev => {
      const next = !prev;
      if (next) {
        const playlistQueue = currentQueue.length > 0 ? currentQueue : getViewQueue();
        const initial = buildShuffleQueue(currentTrack, playlistQueue);
        setShuffleQueue(initial);
      } else {
        setShuffleQueue([]);
      }
      return next;
    });
  };

  const syncPlaylists = (newGlobalPlaylists: Playlist[], directlySavedPlaylist?: Playlist) => {
      StorageService.save('huevify_playlists', newGlobalPlaylists);
      setPlaylists(newGlobalPlaylists);
      notifySync('PLAYLISTS_UPDATE', newGlobalPlaylists);
      if (isSupabaseConfigured()) {
          if (directlySavedPlaylist) {
              SupabaseService.savePlaylist(directlySavedPlaylist).catch(e => console.warn('Supabase save playlist error:', e));
          } else {
              const toSync = newGlobalPlaylists.filter(pl => !currentUser || pl.ownerId === currentUser.id || pl.id === `liked_${currentUser?.id}`);
              toSync.forEach(pl => SupabaseService.savePlaylist(pl).catch(e => console.warn('Supabase save playlist error:', e)));
          }
      }
  };
  const createPlaylist = (name: string, description?: string, cover?: string, isPublic: boolean = false) => {
    const ownerId = currentUser ? currentUser.id : 'guest';
    const creatorName = currentUser ? currentUser.displayName : 'User';
    const creatorAvatar = currentUser?.avatar;
    const newPl: Playlist = { 
      id: `pl_${Date.now()}`, 
      name: name.trim(), 
      description: (description || "").trim(), 
      customCover: cover || undefined, 
      tracks: [], 
      ownerId, 
      creatorName, 
      creatorAvatar, 
      isPublic: isPublic, 
      savedBy: [] 
    };
    const all = [...playlists]; 
    syncPlaylists([...all, newPl], newPl);
  };
  const editPlaylist = (id: string, name: string, description?: string, cover?: string, isPublic?: boolean) => {
    const all = [...playlists];
    let updatedPl: Playlist | undefined;
    const updated = all.map(p => { 
      if (p.id === id) { 
        const isOwner = currentUser ? p.ownerId === currentUser.id : (!p.ownerId || p.ownerId === 'guest');
        if (!isOwner) return p;
        updatedPl = { 
          ...p, 
          name: name.trim(), 
          description: description !== undefined ? description.trim() : p.description, 
          customCover: cover !== undefined ? (cover || undefined) : p.customCover, 
          isPublic: isPublic !== undefined ? isPublic : p.isPublic 
        }; 
        return updatedPl;
      } 
      return p; 
    });
    if (updatedPl) {
      syncPlaylists(updated, updatedPl);
    }
  };
  const openDeleteModal = (id: string) => { setPlaylistToDelete(id); setIsDeleteModalOpen(true); };
  const closeDeleteModal = () => { setIsDeleteModalOpen(false); setPlaylistToDelete(null); };
  const confirmDeletePlaylist = () => { 
    if (!playlistToDelete) return; 
    const id = playlistToDelete; 
    const target = playlists.find(p => p.id === id);
    if (target) {
      const isOwner = currentUser ? target.ownerId === currentUser.id : (!target.ownerId || target.ownerId === 'guest');
      if (!isOwner) {
        closeDeleteModal();
        return;
      }
    }
    if (view.type === 'PLAYLIST' && (view as any).id === id) setViewInternal({ type: 'LIBRARY' }); 
    const all = [...playlists]; 
    const updated = all.filter(p => p.id !== id); 
    syncPlaylists(updated); 
    closeDeleteModal(); 
    if (isSupabaseConfigured()) {
        SupabaseService.deletePlaylist(id).catch(e => console.warn('Supabase delete playlist error:', e));
    }
  };
  const deletePlaylist = (id: string) => openDeleteModal(id);
  const addToPlaylist = (playlistId: string, trackId: string) => { 
      let targetPl: Playlist | undefined;
      const updated = playlists.map(p => { 
          if (p.id === playlistId && !p.tracks.includes(trackId)) {
              const isOwner = currentUser ? p.ownerId === currentUser.id : (!p.ownerId || p.ownerId === 'guest');
              if (!isOwner) return p;
              targetPl = { ...p, tracks: [...p.tracks, trackId] }; 
              return targetPl;
          } 
          return p; 
      }); 
      if (targetPl) {
          syncPlaylists(updated, targetPl); 
      }
  };
  const removeFromPlaylist = (playlistId: string, trackId: string) => { 
      let targetPl: Playlist | undefined;
      const updated = playlists.map(p => { 
          if (p.id === playlistId) {
              const isOwner = currentUser ? p.ownerId === currentUser.id : (!p.ownerId || p.ownerId === 'guest');
              if (!isOwner) return p;
              targetPl = { ...p, tracks: p.tracks.filter(id => id !== trackId) }; 
              return targetPl;
          } 
          return p; 
      }); 
      if (targetPl) {
          syncPlaylists(updated, targetPl); 
      }
  };
  const togglePlaylistSave = (playlistId: string) => { 
    if (!currentUser) return; 
    let targetPl: Playlist | undefined;
    const updated = playlists.map(p => { 
      if (p.id === playlistId) { 
        const saved = p.savedBy || []; 
        const isSaved = saved.includes(currentUser.id); 
        targetPl = { ...p, savedBy: isSaved ? saved.filter(id => id !== currentUser.id) : [...saved, currentUser.id] };
        return targetPl;
      } 
      return p; 
    }); 
    syncPlaylists(updated, targetPl); 
  };
  
  // Account Isolated Likes
  const toggleLike = (trackId: string) => { 
      const likedId = currentUser ? `liked_${currentUser.id}` : 'liked';
      let currentPlaylists = playlists;
      if (!currentPlaylists || currentPlaylists.length === 0) {
          currentPlaylists = StorageService.load<Playlist[]>('huevify_playlists', []);
      }
      currentPlaylists = ensureUserLikedPlaylist(currentPlaylists, currentUser);

      let likedPl = currentPlaylists.find(p => p.id === likedId || (currentUser && p.id.startsWith('liked') && p.ownerId === currentUser.id)); 

      if (!likedPl) {
          likedPl = {
              id: likedId,
              name: 'Liked Songs',
              tracks: [],
              isSystem: true,
              description: 'Your favorite tracks',
              ownerId: currentUser?.id
          };
          currentPlaylists = [likedPl, ...currentPlaylists];
      }

      const isAlreadyLiked = likedPl.tracks.includes(trackId);
      const newTracks = isAlreadyLiked
          ? likedPl.tracks.filter(id => id !== trackId)
          : [...likedPl.tracks, trackId];

      const updatedLikedPl: Playlist = { ...likedPl, id: likedId, ownerId: currentUser?.id, tracks: newTracks };

      const finalPlaylists = currentPlaylists.map(p => {
          if (p.id === likedPl!.id || p.id === likedId) {
              return updatedLikedPl;
          }
          return p;
      });

      if (!finalPlaylists.some(p => p.id === likedId)) {
          finalPlaylists.unshift(updatedLikedPl);
      }

      syncPlaylists(finalPlaylists, updatedLikedPl);

      if (currentUser) {
          StorageService.save(`huevify_liked_${currentUser.id}`, newTracks);
          if (isSupabaseConfigured()) {
              SupabaseService.saveUserPreferences(currentUser.id, { likedTracks: newTracks })
                  .catch(e => console.warn('Supabase liked tracks sync error:', e));
          }
      }
  };
  const isLiked = (trackId: string) => { 
      const likedId = currentUser ? `liked_${currentUser.id}` : 'liked';
      let likedPl = playlists.find(p => p.id === likedId || (currentUser && p.id.startsWith('liked') && p.ownerId === currentUser.id)); 
      if (!likedPl) {
          const stored = StorageService.load<Playlist[]>('huevify_playlists', []);
          likedPl = stored.find(p => p.id === likedId || (currentUser && p.id.startsWith('liked') && p.ownerId === currentUser.id));
      }
      return likedPl ? likedPl.tracks.includes(trackId) : false; 
  };
  
  const toggleAlbumLike = (albumId: string) => { 
    setLikedAlbumIds(prev => {
      const updated = prev.includes(albumId) ? prev.filter(id => id !== albumId) : [...prev, albumId];
      if (currentUser) {
        StorageService.save(`huevify_liked_albums_${currentUser.id}`, updated);
        if (isSupabaseConfigured()) {
          SupabaseService.saveUserPreferences(currentUser.id, { likedAlbumIds: updated }).catch(e => console.warn('Supabase liked albums sync error:', e));
        }
      }
      return updated;
    });
  };
  const isAlbumLiked = (albumId: string) => Boolean(albumId && Array.isArray(likedAlbumIds) && likedAlbumIds.includes(String(albumId)));
  const openAddToPlaylist = (trackId: string) => { setTrackIdToAdd(trackId); setAddToPlaylistOpen(true); };
  const closeAddToPlaylist = () => { setAddToPlaylistOpen(false); setTrackIdToAdd(null); };

  const clearAppCache = async (keepAuth = false) => {
    try {
      showNotification("Очистка кэша приложения...", "info");
      await StorageService.clearAllCache(keepAuth);

      if (isSupabaseConfigured()) {
        setTrackPlaysStatus('loading');
        setMonthlyPlaysStatus('loading');
        const activeUserId = keepAuth ? currentUser?.id : undefined;
        const monthlyFrom = new Date(getMonthlyPlayWindowStart(Date.now()));
        const [remoteCatalog, remoteArtists, remotePlaylists, remoteMod, remotePlaysSync, remoteMonthlyPlays] = await Promise.all([
          SupabaseService.syncReleaseCatalog([], 0, true),
          SupabaseService.fetchArtistAccounts(),
          SupabaseService.fetchPlaylists(activeUserId),
          SupabaseService.fetchModeratorAccount(),
          SupabaseService.syncTrackPlaysIncremental({}),
          SupabaseService.fetchDailyPlaysSince(monthlyFrom.toISOString())
        ]);
        const cleanReleases = Array.isArray(remoteCatalog?.releases) ? remoteCatalog.releases.filter(r => !isTestAlbum(r)) : [];
        const cleanArtists = Array.isArray(remoteArtists) ? remoteArtists.filter(a => !isTestArtist(a)) : [];
        const cleanPlaylists = Array.isArray(remotePlaylists) ? remotePlaylists : [];
        const syncedPlays = remotePlaysSync?.plays || {};

        if (remotePlaysSync) {
          StorageService.save('huevify_plays', syncedPlays);
          StorageService.save(TRACK_PLAYS_SYNC_AT_KEY, Date.now());
          setTrackPlaysStatus('ready');
        } else {
          setTrackPlaysStatus('error');
        }

        if (remoteMonthlyPlays) {
          setMonthlyTrackPlays(remoteMonthlyPlays);
          StorageService.save(MONTHLY_PLAY_CACHE_KEY, { cachedAt: Date.now(), plays: remoteMonthlyPlays });
          setMonthlyPlaysStatus('ready');
        } else {
          setMonthlyPlaysStatus('error');
        }

        setReleaseRequests(cleanReleases);
        if (remoteCatalog) StorageService.save('huevify_release_catalog_cursor', remoteCatalog.cursor);
        StorageService.save('huevify_release_requests', cleanReleases);
        setArtistAccounts(cleanArtists);
        StorageService.save('huevify_artist_accounts', cleanArtists);
        if (keepAuth) {
          syncCurrentArtistFromAccounts(cleanArtists);
        }
        setPlaylists(ensureUserLikedPlaylist(cleanPlaylists, keepAuth ? currentUser : null));
        refreshLibrary(cleanReleases, syncedPlays, { playsConfirmed: Boolean(remotePlaysSync) });
        if (remoteMod) {
          setHasModerator(true);
          StorageService.save('huevify_moderator', remoteMod);
        } else {
          setHasModerator(false);
        }
      } else {
        setReleaseRequests([]);
        setArtistAccounts([]);
        setPlaylists([]);
        setTrackPlaysStatus('ready');
        setMonthlyPlaysStatus('ready');
        refreshLibrary([], {}, { playsConfirmed: true });
      }

      if (!keepAuth) {
        setCurrentUser(null);
        setCurrentArtist(null);
        setCurrentModerator(null);
      }

      showNotification("Кэш успешно очищен!", "success");
    } catch (e) {
      console.warn("Failed clearing cache:", e);
      showNotification("Ошибка при очистке кэша", "error");
    }
  };

  const pauseMainPlayerForOverlay = () => {
    if (pendingTrackLoadTimerRef.current) {
      clearTimeout(pendingTrackLoadTimerRef.current);
      pendingTrackLoadTimerRef.current = null;
    }
    if (crossfadeIntervalRef.current) {
      clearInterval(crossfadeIntervalRef.current);
      crossfadeIntervalRef.current = null;
    }
    clearAudioRetry();
    try {
      audioRefA.current.pause();
      audioRefA.current.preload = 'none';
      audioRefB.current.pause();
      audioRefB.current.preload = 'none';
    } catch {}
    setIsPlaying(false);
  };

  const openWrapped2026 = () => {
    if (currentUser) {
      StorageService.save(`huevify_wrapped_2026_seen_${currentUser.id}`, true);
    }
    pauseMainPlayerForOverlay();
    setMobilePlayerOpen(false);
    setFullScreenLyricsOpen(false);
    setQueueOpen(false);
    setView({ type: 'WRAPPED_2026' });
  };

  const exitWrapped2026 = () => {
    if (currentUser) {
      StorageService.save(`huevify_wrapped_2026_seen_${currentUser.id}`, true);
    }
    if (history.length > 0) {
      const nonWrappedIdx = [...history].reverse().findIndex(v => v.type !== 'WRAPPED_2026');
      if (nonWrappedIdx !== -1) {
        const targetIdx = history.length - 1 - nonWrappedIdx;
        const target = history[targetIdx];
        setHistory(history.slice(0, targetIdx));
        setViewInternal(target);
        syncWrappedHash(target);
        return;
      }
    }
    setViewInternal({ type: 'HOME' });
    syncWrappedHash({ type: 'HOME' });
  };

  const loadOrComputeWrapped2026 = async (forceRefresh = false): Promise<Wrapped2026Summary | null> => {
    if (!currentUser) return null;
    if (wrappedComputePromiseRef.current && !forceRefresh) {
      return wrappedComputePromiseRef.current;
    }

    if (!isGlobalTimeSynced()) {
      await syncGlobalServerTime(1200).catch(() => false);
    }

    const userId = currentUser.id;
    const nowMs = getGlobalNowMs();
    const startMs = Date.parse(WRAPPED_PERIOD_START_ISO);
    const endMs = Date.parse(WRAPPED_PERIOD_END_ISO);
    const isPeriodClosed = Number.isFinite(endMs) && nowMs >= endMs;

    const cacheKey = `huevify_wrapped_2026_${userId}`;
    const refreshedDateKey = `huevify_wrapped_2026_refreshed_date_${userId}`;
    const todayLocalKey = getLocalDateKey(nowMs);
    const localCached = StorageService.load<Wrapped2026Summary | null>(cacheKey, null);
    const parsedGeneratedMs = localCached?.generatedAt ? Date.parse(localCached.generatedAt) : NaN;
    const lastRefreshedLocalDate =
      StorageService.load<string | null>(refreshedDateKey, null) ||
      (Number.isFinite(parsedGeneratedMs) ? getLocalDateKey(parsedGeneratedMs) : null);

    const matchesPeriodAndVersion = (summary: Wrapped2026Summary | null | undefined): summary is Wrapped2026Summary =>
      Boolean(
        summary &&
          summary.version === WRAPPED_DATA_VERSION &&
          summary.periodStartISO === WRAPPED_PERIOD_START_ISO &&
          summary.periodEndISO === WRAPPED_PERIOD_END_ISO
      );

    const isLocalFinalized = isPeriodClosed && isWrapped2026SummaryFinalized(localCached, nowMs);
    const isFreshForToday =
      !isPeriodClosed &&
      matchesPeriodAndVersion(localCached) &&
      lastRefreshedLocalDate === todayLocalKey;

    if (!forceRefresh && localCached && (isLocalFinalized || isFreshForToday)) {
      if (
        !wrapped2026Summary ||
        wrapped2026Summary.version !== localCached.version ||
        wrapped2026Summary.generatedAt !== localCached.generatedAt ||
        wrapped2026Summary.completedAt !== localCached.completedAt
      ) {
        setWrapped2026Summary(localCached);
      }
      StorageService.save(refreshedDateKey, todayLocalKey);
      return localCached;
    }

    if (localCached && !wrapped2026Summary) {
      setWrapped2026Summary(localCached);
    }

    const run = async (): Promise<Wrapped2026Summary | null> => {
      setIsWrapped2026Loading(true);
      try {
        const savedRemote = isSupabaseConfigured()
          ? await SupabaseService.fetchWrapped2026Result(userId)
          : null;

        if (!forceRefresh && isPeriodClosed && isWrapped2026SummaryFinalized(savedRemote, nowMs)) {
          let frozenRemote = savedRemote!;
          if (localCached?.completedAt && !frozenRemote.completedAt) {
            frozenRemote = { ...frozenRemote, completedAt: localCached.completedAt };
            if (isSupabaseConfigured()) {
              SupabaseService.saveWrapped2026Result(frozenRemote).catch(e =>
                console.warn('Supabase saveWrapped2026Result completedAt sync failed:', e)
              );
            }
          }
          setWrapped2026Summary(frozenRemote);
          StorageService.save(cacheKey, frozenRemote);
          StorageService.save(refreshedDateKey, getLocalDateKey(nowMs));
          return frozenRemote;
        }

        if (savedRemote?.completedAt && !localCached?.completedAt) {
          StorageService.save(cacheKey, savedRemote);
        }

        const existingSaved = savedRemote || localCached;

        if (!tracks || tracks.length === 0) {
          if (existingSaved) {
            setWrapped2026Summary(existingSaved);
            return existingSaved;
          }
          return null;
        }

        const [remoteLogs, cohortStats] = await Promise.all([
          isSupabaseConfigured() ? SupabaseService.fetchUserWrappedPlayLogs2026(userId) : Promise.resolve(null),
          isSupabaseConfigured() ? SupabaseService.fetchWrapped2026CohortStats() : Promise.resolve(null),
        ]);

        if (isSupabaseConfigured() && remoteLogs === null && existingSaved) {
          setWrapped2026Summary(existingSaved);
          return existingSaved;
        }

        const canonicalIdMap = new Map<string, string>();
        tracks.forEach(t => {
          canonicalIdMap.set(t.id, t.id);
          (t.legacyIds || []).forEach(lid => {
            if (lid && !canonicalIdMap.has(lid)) canonicalIdMap.set(lid, t.id);
          });
        });

        const userCandidates = new Set(
          [
            userId,
            `user_${userId}`,
            ...(userId.startsWith('user_') ? [userId.slice(5)] : []),
          ].filter(Boolean)
        );
        const localStreamLogs: WrappedPlayLogEvent[] = StorageService.load<UserStreamRecord[]>('huevify_stream_history', [])
          .filter(entry => {
            if (!entry?.trackId || !Number.isFinite(entry.timestamp)) return false;
            if (entry.timestamp < startMs || entry.timestamp >= endMs) return false;
            if (!entry.userId) return false;
            return userCandidates.has(entry.userId);
          })
          .map(entry => ({ trackId: entry.trackId, timestamp: entry.timestamp }));

        const mergedLogsMap = new Map<string, WrappedPlayLogEvent>();
        const remoteTimestampsByCanonicalTrack = new Map<string, number[]>();
        (remoteLogs || []).forEach(ev => {
          const k = `${ev.trackId}:${ev.timestamp}`;
          if (!mergedLogsMap.has(k)) {
            mergedLogsMap.set(k, ev);
            const cid = canonicalIdMap.get(ev.trackId) || ev.trackId;
            const arr = remoteTimestampsByCanonicalTrack.get(cid);
            if (arr) arr.push(ev.timestamp);
            else remoteTimestampsByCanonicalTrack.set(cid, [ev.timestamp]);
          }
        });
        localStreamLogs.forEach(ev => {
          const cid = canonicalIdMap.get(ev.trackId) || ev.trackId;
          const remoteTimes = remoteTimestampsByCanonicalTrack.get(cid);
          if (remoteTimes && remoteTimes.some(rt => Math.abs(rt - ev.timestamp) <= 30_000)) {
            return;
          }
          const k = `${ev.trackId}:${ev.timestamp}`;
          if (!mergedLogsMap.has(k)) mergedLogsMap.set(k, ev);
        });

        const likedId = `liked_${userId}`;
        const likedPl = playlists.find(p => p.id === likedId || (p.id.startsWith('liked') && p.ownerId === userId));
        const likedTrackIds = likedPl?.tracks || StorageService.load<string[]>(`huevify_liked_${userId}`, []);

        const mergedLogs = Array.from(mergedLogsMap.values());
        let tracksForWrapped = tracks;
        if (isSupabaseConfigured() && mergedLogs.length > 0) {
          const logCounts = new Map<string, number>();
          mergedLogs.forEach(ev => logCounts.set(ev.trackId, (logCounts.get(ev.trackId) || 0) + 1));
          const topIds = Array.from(logCounts.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map(([id]) => id);
          const candidateTracks = topIds
            .map(id => tracks.find(t => t.id === id || (t.legacyIds || []).includes(id)))
            .filter((t): t is Track => Boolean(t && !t.lyrics && (!t.syncedLyrics || t.syncedLyrics.length === 0)));
          if (candidateTracks.length > 0) {
            const fetchedLyrics = await Promise.all(
              candidateTracks.slice(0, 2).map(t =>
                SupabaseService.fetchLyrics({ hueq: t.hueq, trackId: t.id })
                  .then(res => ({ id: t.id, res }))
                  .catch(() => ({ id: t.id, res: null }))
              )
            );
            const patchMap = new Map<string, { lyrics?: string; syncedLyrics?: any }>();
            fetchedLyrics.forEach(({ id, res }) => {
              if (res && (res.lyrics || (res.syncedLyrics && res.syncedLyrics.length > 0))) {
                patchMap.set(id, res);
              }
            });
            if (patchMap.size > 0) {
              tracksForWrapped = tracks.map(t => {
                const p = patchMap.get(t.id);
                return p
                  ? { ...t, lyrics: p.lyrics || t.lyrics, syncedLyrics: p.syncedLyrics || t.syncedLyrics }
                  : t;
              });
            }
          }
        }

        const computed = computeWrapped2026Summary({
          user: currentUser,
          logs: mergedLogs,
          tracks: tracksForWrapped,
          albums,
          artistAccounts,
          playlists,
          likedTrackIds,
          likedAlbumIds,
          followedArtists,
          getTrackCover,
          getAlbumCover,
          getArtistAvatar,
          existingSnippets: existingSaved?.soundtrackSnippets,
          existingVersion: existingSaved?.version,
          cohortStatusCounts: cohortStats,
          nowMs,
        });

        if (existingSaved?.completedAt) {
          computed.completedAt = existingSaved.completedAt;
        }

        setWrapped2026Summary(computed);
        if (!isSupabaseConfigured() || remoteLogs !== null) {
          StorageService.save(cacheKey, computed);
          StorageService.save(refreshedDateKey, getLocalDateKey(nowMs));

          if (isSupabaseConfigured()) {
            SupabaseService.saveWrapped2026Result(computed).catch(e =>
              console.warn('Supabase saveWrapped2026Result background sync failed:', e)
            );
          }
        }

        return computed;
      } catch (e) {
        console.warn('loadOrComputeWrapped2026 error:', e);
        return existingSummaryFallback(localCached);
      } finally {
        setIsWrapped2026Loading(false);
        wrappedComputePromiseRef.current = null;
      }
    };

    const existingSummaryFallback = (cached: Wrapped2026Summary | null) => {
      if (cached) setWrapped2026Summary(cached);
      return cached;
    };

    const promise = run();
    wrappedComputePromiseRef.current = promise;
    return promise;
  };

  const markWrapped2026Completed = async (): Promise<void> => {
    if (!currentUser || !wrapped2026Summary) return;
    if (wrapped2026Summary.completedAt) return;
    const completedAt = new Date().toISOString();
    const updated: Wrapped2026Summary = {
      ...wrapped2026Summary,
      completedAt,
    };
    setWrapped2026Summary(updated);
    StorageService.save(`huevify_wrapped_2026_${currentUser.id}`, updated);
    if (isSupabaseConfigured()) {
      await SupabaseService.saveWrapped2026Result(updated).catch(e =>
        console.warn('markWrapped2026Completed remote sync failed:', e)
      );
    }
  };

  const saveWrapped2026PlaylistAction = async (): Promise<Playlist | null> => {
    if (!currentUser || !wrapped2026Summary || wrapped2026Summary.topTracks.length === 0) return null;
    const trackIds = wrapped2026Summary.topTracks.map(t => t.trackId).slice(0, 50);
    const coverUrl = wrapped2026Summary.topTracks[0]?.cover || undefined;
    const playlist = await SupabaseService.saveWrapped2026Playlist(
      currentUser.id,
      currentUser.displayName || currentUser.username,
      currentUser.avatarThumb || currentUser.avatar,
      trackIds,
      coverUrl
    );
    if (playlist) {
      const existingIdx = playlists.findIndex(p => p.id === playlist.id);
      const nextList =
        existingIdx >= 0
          ? playlists.map(p => (p.id === playlist.id ? playlist : p))
          : [...playlists, playlist];
      syncPlaylists(nextList, playlist);
      showNotification('Плейлист «YOUR YEAR IN 50 TRACKS» сохранён в медиатеку!', 'success');
    }
    return playlist;
  };

  useEffect(() => {
    if (!currentUser) {
      setWrapped2026Summary(null);
      wrappedAutoOpenCheckedUserRef.current = null;
      return;
    }
    const cached = StorageService.load<Wrapped2026Summary | null>(`huevify_wrapped_2026_${currentUser.id}`, null);
    setWrapped2026Summary(cached);
    if (cached) {
      StorageService.save(`huevify_wrapped_2026_seen_${currentUser.id}`, true);
    }
  }, [currentUser?.id]);

  const hasCatalogTracks = tracks.length > 0;
  const viewTypeRef = useRef(view.type);
  viewTypeRef.current = view.type;

  useEffect(() => {
    if (!currentUser || !isInitialized || !hasCatalogTracks || isArtistHubOpen) return;
    if (pendingDeepLink) return;
    const userId = currentUser.id;
    if (wrappedAutoOpenCheckedUserRef.current === userId) return;
    wrappedAutoOpenCheckedUserRef.current = userId;

    const seenKey = `huevify_wrapped_2026_seen_${userId}`;
    const cacheKey = `huevify_wrapped_2026_${userId}`;
    const cached = StorageService.load<Wrapped2026Summary | null>(cacheKey, null);
    const alreadySeen = StorageService.load<boolean>(seenKey, false) || Boolean(cached);

    const nowMs = getGlobalNowMs();
    const endMs = Date.parse(WRAPPED_PERIOD_END_ISO);
    const isPeriodClosed = Number.isFinite(endMs) && nowMs >= endMs;
    const isCachedUsable = Boolean(
      cached &&
        cached.version === WRAPPED_DATA_VERSION &&
        cached.periodStartISO === WRAPPED_PERIOD_START_ISO &&
        cached.periodEndISO === WRAPPED_PERIOD_END_ISO &&
        (!isPeriodClosed || isWrapped2026SummaryFinalized(cached, nowMs))
    );

    if (alreadySeen) {
      StorageService.save(seenKey, true);
      if (!isCachedUsable && isSupabaseConfigured()) {
        SupabaseService.fetchWrapped2026Result(userId).then(res => {
          if (
            res &&
            res.version === WRAPPED_DATA_VERSION &&
            res.periodStartISO === WRAPPED_PERIOD_START_ISO &&
            res.periodEndISO === WRAPPED_PERIOD_END_ISO &&
            (!isPeriodClosed || isWrapped2026SummaryFinalized(res, getGlobalNowMs()))
          ) {
            setWrapped2026Summary(res);
            StorageService.save(cacheKey, res);
          }
        });
      }
      return;
    }

    let active = true;
    let finished = false;
    (async () => {
      if (isSupabaseConfigured()) {
        const res = await SupabaseService.fetchWrapped2026Result(userId).catch(() => null);
        if (!active) return;
        if (res) {
          if (
            res.version === WRAPPED_DATA_VERSION &&
            res.periodStartISO === WRAPPED_PERIOD_START_ISO &&
            res.periodEndISO === WRAPPED_PERIOD_END_ISO
          ) {
            setWrapped2026Summary(res);
            StorageService.save(cacheKey, res);
          }
          StorageService.save(seenKey, true);
          finished = true;
          return;
        }
      }

      if (!active) return;
      finished = true;
      StorageService.save(seenKey, true);
      if (viewTypeRef.current !== 'WRAPPED_2026') {
        openWrapped2026();
      }
    })();

    return () => {
      active = false;
      if (!finished) {
        wrappedAutoOpenCheckedUserRef.current = null;
      }
    };
  }, [currentUser?.id, isInitialized, hasCatalogTracks, isArtistHubOpen, pendingDeepLink]);

  useEffect(() => {
    if (view.type !== 'WRAPPED_2026' || !currentUser || !hasCatalogTracks) return;
    loadOrComputeWrapped2026();
  }, [dailyDateKey, view.type, currentUser?.id, hasCatalogTracks]);

  if (!isInitialized && currentUser) {
      return <LibraryLoadingScreen />;
  }

  return (
    <StoreContext.Provider value={{
      t,
      currentUser, login, register, logout, updateUserProfile,
      appSettings, updateSettings, dailyChart, weeklyChart, trackPlaysStatus,
      getAlbumCover, changeAlbumCover, getTrackCover, getArtistAvatar,
      isArtistHubOpen, setArtistHubOpen, currentArtist, currentModerator, artistAccounts,
      registerArtist, registerModerator, loginArtistOrMod, logoutArtistHub, submitRelease, submitProfileEdit, deleteRelease, completeAnnouncementTransition, deleteLegacyTrack, updateReleaseRequest, deleteArtistAccount, changeArtistPassword, changeModeratorPassword,
      approveArtist, rejectArtist, approveRelease, rejectRelease, approveProfileEdit, rejectProfileEdit,
      verificationRequests, submitVerificationRequest, startReviewVerificationRequest, approveVerificationRequest, rejectVerificationRequest, getArtistVerificationCriteria,
      userVerificationRequests, myUserVerification, myUserVerificationLoaded, userStreamRestrictions, myActiveRestriction, isUserStreamCountable, usersDirectory,
      isUserVerificationPromptOpen, setUserVerificationPromptOpen, isUserVerificationModalOpen, setUserVerificationModalOpen, isRestrictionNoticeOpen, setRestrictionNoticeOpen,
      getUserAccountCreatedAt, getUserListeningHistory7Days, submitUserVerificationRequest, updateUserVerificationStatus, applyUserStreamRestriction, liftUserStreamRestriction, refreshUserModerationData,
      editorialPlaylists, editorialSubmissions, submitEditorialTrackRequest, markEditorialDecisionsSeen, approveEditorialSubmission, rejectEditorialSubmission, updateEditorialPlaylistTracks,
      releaseRequests, profileEditRequests, hasModerator, existingArtists, getTrackByHueq,
      tracks, setTracks, albums, playlists, recommendations, dailyMix, recentlyPlayed, recentContexts, followedArtists, blockedArtists, blockedTrackIds, userListeningHistory: currentUser && listeningHistoryUserId === currentUser.id ? listeningHistory : [], dailyDateKey, currentTrack, setCurrentTrack, currentQueue, isPlaying, playMode, isShuffle, volume, progress, duration, view,
      isCreatePlaylistOpen, setCreatePlaylistOpen, playlistIdToEdit, setPlaylistIdToEdit,
      isMobilePlayerOpen, setMobilePlayerOpen,
      isFullScreenLyricsOpen, setFullScreenLyricsOpen, toggleFullScreenLyrics,
      isQueueOpen, setQueueOpen, toggleQueue, shuffleQueue, reshuffleQueue, getUpcomingTracks, removeFromQueue, clearQueue,
      isAddToPlaylistOpen, trackIdToAdd, openAddToPlaylist, closeAddToPlaylist,
      isDeleteModalOpen, playlistToDelete, openDeleteModal, closeDeleteModal, confirmDeletePlaylist,
      isProfileModalOpen, setProfileModalOpen, likedPlaylistId, notifications, showNotification, dismissNotification,
      shareModalData, openShareModal, closeShareModal, popularMode, setPopularMode,
      setView, goToArtist, getArtistStats, toggleFollowArtist, isArtistFollowed, toggleBlockArtist, isArtistBlocked, toggleBlockTrack, isTrackBlocked, isTrackIdBlocked, goBack, playTrack, playNext, togglePlay, nextTrack, prevTrack, seek, getPlaybackSnapshot, setVolume, toggleRepeat, toggleShuffle,
      createPlaylist, editPlaylist, deletePlaylist, addToPlaylist, removeFromPlaylist, togglePlaylistSave, toggleLike, isLiked,
      toggleAlbumLike, isAlbumLiked, isSupabaseConnected, clearAppCache, getTrackStreamInfo, reloadArtistAndModerationData,
      wrapped2026Summary, isWrapped2026Loading, loadOrComputeWrapped2026, markWrapped2026Completed, saveWrapped2026PlaylistAction, pauseMainPlayerForOverlay, openWrapped2026, exitWrapped2026,
      firstTrack2027, markFirstTrack2027Opened
    }}>
      {children}
    </StoreContext.Provider>
  );
};
