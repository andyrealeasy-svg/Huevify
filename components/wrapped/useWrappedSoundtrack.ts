import { useCallback, useEffect, useRef, useState } from 'react';
import { WrappedSoundtrackSnippet } from '../../types';

const toPerceptualVolume = (v: number): number => {
  const clamped = Math.max(0, Math.min(1, v));
  if (clamped === 0) return 0;
  return Math.round(Math.pow(clamped, 2) * 10000) / 10000;
};

const normalizeUrl = (raw?: string): string => {
  if (!raw) return '';
  try {
    return new URL(raw.trim(), typeof window !== 'undefined' ? window.location.href : 'https://huevify.local').href;
  } catch {
    return raw.trim();
  }
};

export interface UseWrappedSoundtrackOptions {
  loopSnippet?: boolean;
  onSnippetEnd?: () => void;
}

export interface UseWrappedSoundtrackResult {
  isUnlocked: boolean;
  isMuted: boolean;
  isPlayingSnippet: boolean;
  volume: number;
  activeSnippet: WrappedSoundtrackSnippet | null;
  unlockAndPlay: (snippet: WrappedSoundtrackSnippet | null) => void;
  toggleMute: () => void;
  setVolume: (vol: number) => void;
  stopSoundtrack: () => void;
}

export function useWrappedSoundtrack(
  snippet: WrappedSoundtrackSnippet | null,
  enabled: boolean,
  options?: UseWrappedSoundtrackOptions
): UseWrappedSoundtrackResult {
  const loopSnippet = options?.loopSnippet ?? true;
  const onSnippetEnd = options?.onSnippetEnd;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fadeTimerRef = useRef<number | null>(null);
  const currentTrackUrlRef = useRef<string>('');
  const currentTrackIdRef = useRef<string>('');
  const advancingFragmentRef = useRef<boolean>(false);
  const activeSnippetRef = useRef<WrappedSoundtrackSnippet | null>(snippet);
  activeSnippetRef.current = snippet;

  const loopSnippetRef = useRef<boolean>(loopSnippet);
  loopSnippetRef.current = loopSnippet;
  const onSnippetEndRef = useRef<(() => void) | undefined>(onSnippetEnd);
  onSnippetEndRef.current = onSnippetEnd;

  const [isUnlocked, setIsUnlocked] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolumeState] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('huevify_wrapped_volume');
      if (saved !== null) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed)) return Math.max(0, Math.min(1, parsed));
      }
    } catch {}
    return 0.8;
  });
  const [isPlayingSnippet, setIsPlayingSnippet] = useState(false);

  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const isUnlockedRef = useRef(isUnlocked);
  isUnlockedRef.current = isUnlocked;

  const clearFade = useCallback(() => {
    if (fadeTimerRef.current !== null) {
      window.clearInterval(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
  }, []);

  const fadeAudioVolume = useCallback(
    (audio: HTMLAudioElement, targetVol: number, durationMs = 380, onDone?: () => void) => {
      clearFade();
      const startVol = audio.volume;
      const steps = 12;
      const stepMs = Math.max(16, Math.round(durationMs / steps));
      let step = 0;
      fadeTimerRef.current = window.setInterval(() => {
        step++;
        const ratio = Math.min(1, step / steps);
        audio.volume = Math.max(0, Math.min(1, startVol + (targetVol - startVol) * ratio));
        if (ratio >= 1) {
          clearFade();
          onDone?.();
        }
      }, stepMs);
    },
    [clearFade]
  );

  const getAudio = useCallback((): HTMLAudioElement => {
    if (!audioRef.current) {
      const audio = new Audio();
      audio.preload = 'metadata';
      audioRef.current = audio;
    }
    return audioRef.current;
  }, []);

  const stopSoundtrack = useCallback(() => {
    clearFade();
    advancingFragmentRef.current = false;
    const audio = audioRef.current;
    if (audio) {
      try {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } catch {}
    }
    currentTrackUrlRef.current = '';
    currentTrackIdRef.current = '';
    setIsPlayingSnippet(false);
  }, [clearFade]);

  const attachPlaybackListeners = useCallback((audio: HTMLAudioElement) => {
    audio.ontimeupdate = () => {
      const s = activeSnippetRef.current;
      if (!s) return;
      const winStart = s.startSec;
      const maxTrackEnd =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? Math.max(winStart + 4, audio.duration - 0.35)
          : winStart + Math.max(6, s.durationSec || 12);
      const winEnd = Math.min(maxTrackEnd, winStart + Math.max(6, s.durationSec || 12));

      if (audio.currentTime >= winEnd) {
        if (!loopSnippetRef.current && onSnippetEndRef.current) {
          if (advancingFragmentRef.current) return;
          advancingFragmentRef.current = true;
          fadeAudioVolume(audio, 0, 380, () => {
            try {
              audio.pause();
            } catch {}
            onSnippetEndRef.current?.();
          });
        } else {
          try {
            audio.currentTime = Math.min(winStart, Math.max(0, (audio.duration || winStart + 12) - 4));
          } catch {}
        }
      }
    };

    audio.onended = () => {
      if (!loopSnippetRef.current && onSnippetEndRef.current) {
        if (advancingFragmentRef.current) return;
        advancingFragmentRef.current = true;
        onSnippetEndRef.current();
      }
    };
  }, [fadeAudioVolume]);

  const startSnippetPlayback = useCallback(
    (target: WrappedSoundtrackSnippet | null) => {
      if (!target || !target.url || !enabled || !isUnlockedRef.current) return;

      const audio = getAudio();
      attachPlaybackListeners(audio);
      const nextNormUrl = normalizeUrl(target.url);
      const targetVol = isMutedRef.current ? 0 : toPerceptualVolume(volumeRef.current);

      // Seamless continuation across consecutive screens sharing the same chapter track in STORY mode
      if (
        loopSnippetRef.current &&
        currentTrackUrlRef.current === nextNormUrl &&
        currentTrackIdRef.current === target.trackId &&
        !audio.error &&
        !audio.paused
      ) {
        return;
      }

      const seekAndFadeIn = () => {
        advancingFragmentRef.current = false;
        const maxDur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : target.startSec + 14;
        const safeStart = Math.max(0, Math.min(target.startSec, Math.max(0, maxDur - 4)));
        try {
          if (Math.abs((audio.currentTime || 0) - safeStart) > 0.6) {
            audio.currentTime = safeStart;
          }
        } catch {}
        audio.volume = 0;
        audio.muted = isMutedRef.current;
        audio
          .play()
          .then(() => {
            setIsPlayingSnippet(true);
            fadeAudioVolume(audio, targetVol, 460);
          })
          .catch(() => {
            setIsPlayingSnippet(false);
          });
      };

      // Reuse already-loaded audio element if same track URL is active/paused
      if (currentTrackUrlRef.current === nextNormUrl && !audio.error) {
        currentTrackIdRef.current = target.trackId;
        if (!audio.paused) {
          fadeAudioVolume(audio, 0, 180, () => {
            seekAndFadeIn();
          });
        } else {
          seekAndFadeIn();
        }
        return;
      }

      clearFade();
      advancingFragmentRef.current = false;
      try {
        audio.pause();
      } catch {}

      currentTrackUrlRef.current = nextNormUrl;
      currentTrackIdRef.current = target.trackId;
      audio.preload = 'metadata';
      audio.src = target.url;
      audio.volume = 0;
      audio.muted = isMutedRef.current;

      const onLoadedMetadata = () => {
        audio.removeEventListener('loadedmetadata', onLoadedMetadata);
        audio.removeEventListener('error', onAudioError);
        if (currentTrackUrlRef.current !== nextNormUrl) return;
        seekAndFadeIn();
      };

      const onAudioError = () => {
        audio.removeEventListener('loadedmetadata', onLoadedMetadata);
        audio.removeEventListener('error', onAudioError);
        if (!loopSnippetRef.current && onSnippetEndRef.current && !advancingFragmentRef.current) {
          advancingFragmentRef.current = true;
          window.setTimeout(() => onSnippetEndRef.current?.(), 350);
        }
      };

      audio.addEventListener('loadedmetadata', onLoadedMetadata);
      audio.addEventListener('error', onAudioError);
    },
    [attachPlaybackListeners, clearFade, enabled, fadeAudioVolume, getAudio]
  );

  // React to active snippet or enabled state changes after unlock
  useEffect(() => {
    if (!enabled) {
      stopSoundtrack();
      return;
    }
    if (!isUnlocked || !snippet) return;
    startSnippetPlayback(snippet);
  }, [enabled, isUnlocked, snippet?.screen, snippet?.trackId, snippet?.startSec, startSnippetPlayback, stopSoundtrack]);

  // Keep muted & volume synced
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = isMuted;
    if (!fadeTimerRef.current) {
      audio.volume = isMuted ? 0 : toPerceptualVolume(volume);
    }
  }, [isMuted, volume]);

  // Stop & release on unmount
  useEffect(() => {
    return () => {
      stopSoundtrack();
    };
  }, [stopSoundtrack]);

  const unlockAndPlay = useCallback(
    (initialSnippet: WrappedSoundtrackSnippet | null) => {
      isUnlockedRef.current = true;
      setIsUnlocked(true);
      if (initialSnippet) {
        activeSnippetRef.current = initialSnippet;
        startSnippetPlayback(initialSnippet);
      }
    },
    [startSnippetPlayback]
  );

  const toggleMute = useCallback(() => {
    setIsMuted(prev => {
      const next = !prev;
      isMutedRef.current = next;
      const audio = audioRef.current;
      if (audio) {
        audio.muted = next;
        audio.volume = next ? 0 : toPerceptualVolume(volumeRef.current);
      }
      if (!next && activeSnippetRef.current) {
        isUnlockedRef.current = true;
        setIsUnlocked(true);
        startSnippetPlayback(activeSnippetRef.current);
      }
      return next;
    });
  }, [startSnippetPlayback]);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    volumeRef.current = clamped;
    setVolumeState(clamped);
    try {
      localStorage.setItem('huevify_wrapped_volume', String(clamped));
    } catch {}
    if (clamped > 0 && isMutedRef.current) {
      isMutedRef.current = false;
      setIsMuted(false);
    }
    const audio = audioRef.current;
    if (audio) {
      audio.muted = clamped === 0;
      audio.volume = toPerceptualVolume(clamped);
    }
  }, []);

  return {
    isUnlocked,
    isMuted,
    isPlayingSnippet,
    volume,
    activeSnippet: snippet,
    unlockAndPlay,
    toggleMute,
    setVolume,
    stopSoundtrack,
  };
}
