import React, { Component, ReactNode, useState } from 'react';
import { StoreProvider, useStore } from './context/StoreContext.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { NowPlayingSidebar } from './components/NowPlayingSidebar.tsx';
import { Player } from './components/Player.tsx';
import { MobileNav } from './components/MobileNav.tsx';
import { FullScreenPlayer } from './components/FullScreenPlayer.tsx';
import { FullScreenLyrics } from './components/FullScreenLyrics.tsx';
import { CreatePlaylistModal } from './components/CreatePlaylistModal.tsx';
import { AddToPlaylistModal } from './components/AddToPlaylistModal.tsx';
import { DeletePlaylistModal } from './components/DeletePlaylistModal.tsx';
import { ProfileModal } from './components/ProfileModal.tsx';
import { QueueModal } from './components/QueueModal.tsx';
import { ArtistHub } from './components/ArtistHub.tsx';
import { ShareModal } from './components/ShareModal.tsx';
import { Auth } from './components/Auth.tsx';
import { Home } from './pages/Home.tsx';
import { Search } from './pages/Search.tsx';
import { Library } from './pages/Library.tsx';
import { Wrapped2026Experience } from './components/wrapped/Wrapped2026Experience.tsx';
import { SnowfallOverlay } from './components/SnowfallOverlay.tsx';
import { NewYearWelcomeModal } from './components/NewYearWelcomeModal.tsx';
import { UserVerificationPromptModal } from './components/UserVerificationPromptModal.tsx';
import { UserVerificationModal } from './components/UserVerificationModal.tsx';
import { StreamRestrictionModal } from './components/StreamRestrictionModal.tsx';
import { XCircle, CheckCircle, ShieldAlert } from './components/Icons.tsx';

interface ErrorBoundaryProps {
  children?: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error?: any;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(error: any): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.error("Uncaught error:", error, errorInfo);
  }

  handleReset = () => {
    try {
      // Clear view from sessionStorage/hash if any
      if (window.location.hash) {
        window.location.hash = '';
      }
    } catch {}
    this.setState({ hasError: false, error: undefined });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      let isEn = false;
      try {
        const raw = window.localStorage.getItem('huevify_settings');
        if (raw && JSON.parse(raw)?.language === 'English') isEn = true;
      } catch {}
      return (
        <div className="flex flex-col items-center justify-center h-screen w-full bg-black text-white p-6 text-center">
          <div className="w-16 h-16 bg-red-600 rounded-full flex items-center justify-center mb-4 shadow-lg shadow-red-600/30">
             <span className="text-2xl font-bold">!</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-bold mb-2">{isEn ? 'Something went wrong.' : 'Что-то пошло не так.'}</h1>
          <p className="text-secondary text-sm mb-4 max-w-sm">
            {isEn
              ? 'An error occurred while loading the page. Please try reloading the app.'
              : 'Произошла ошибка при загрузке страницы. Попробуйте перезагрузить приложение.'}
          </p>
          {this.state.error && (
            <div className="max-w-md w-full bg-red-950/40 border border-red-800/40 rounded-xl p-3 mb-6 text-left overflow-auto max-h-40 text-xs font-mono text-red-300">
              {String(this.state.error?.message || this.state.error)}
            </div>
          )}
          <button 
            onClick={this.handleReset} 
            className="px-6 py-2.5 bg-white text-black font-bold rounded-full hover:scale-105 active:scale-95 transition shadow-lg"
          >
            {isEn ? 'Reload' : 'Перезагрузить'}
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

const NotificationOverlay = () => {
    const { notifications, dismissNotification, appSettings } = useStore();
    const isLiquidGlass = appSettings?.liquidGlassNav !== false;

    if (notifications.length === 0) return null;

    return (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[300] flex flex-col gap-2 w-full max-w-sm px-4 pointer-events-none">
            {notifications.map(n => (
                <div 
                    key={n.id} 
                    className={`p-3.5 md:p-4 rounded-2xl md:rounded-lg shadow-2xl flex items-center justify-between gap-3 animate-slide-in-bottom pointer-events-auto transition-all ${
                        isLiquidGlass
                          ? n.type === 'error'
                            ? 'max-md:bg-red-950/70 max-md:backdrop-blur-2xl max-md:border max-md:border-red-400/30 max-md:shadow-[0_12px_32px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.3)] md:bg-red-600 text-white'
                            : n.type === 'success'
                            ? 'max-md:bg-emerald-950/70 max-md:backdrop-blur-2xl max-md:border max-md:border-emerald-400/30 max-md:shadow-[0_12px_32px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.3)] md:bg-green-600 text-white'
                            : 'max-md:bg-zinc-900/70 max-md:backdrop-blur-2xl max-md:border max-md:border-white/20 max-md:shadow-[0_12px_32px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.3)] md:bg-surface-highlight md:border md:border-primary text-white'
                          : n.type === 'error' ? 'bg-red-600 text-white' : 
                            n.type === 'success' ? 'bg-green-600 text-white' : 
                            'bg-surface-highlight text-white border border-primary'
                    }`}
                >
                    <div className="flex items-center gap-3">
                        {n.type === 'error' && <XCircle size={20}/>}
                        {n.type === 'success' && <CheckCircle size={20}/>}
                        {n.type === 'info' && <ShieldAlert size={20}/>}
                        <span className="text-sm font-bold">{n.message}</span>
                    </div>
                    <button onClick={() => dismissNotification(n.id)} className="text-white/80 hover:text-white text-xs md:text-sm font-semibold px-2 py-1 rounded-full max-md:bg-white/10">OK</button>
                </div>
            ))}
        </div>
    );
};

const MainView = () => {
  const { view } = useStore();

  const renderContent = () => {
    switch (view.type) {
      case 'HOME': return <Home />;
      case 'SEARCH': return <Search />;
      case 'GENRE': return <Search />;
      case 'LIBRARY': return <Library />;
      case 'PLAYLIST': return <Library />;
      case 'ALBUM': return <Library />;
      case 'ARTIST': return <Library />;
      case 'ARTIST_DISCOGRAPHY': return <Library />;
      case 'CHARTS': return <Library />;
      case 'WEEKLY_CHARTS': return <Library />;
      default: return <Home />;
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-background min-h-0 overflow-hidden relative">
      {renderContent()}
    </div>
  );
};

const AppContent = () => {
    const { currentUser, view, appSettings } = useStore();
    const isNewYearEnabled = appSettings?.newYearThemeEnabled !== false;
    const [isNowPlayingOpen, setIsNowPlayingOpen] = useState<boolean>(() => {
        try {
            return localStorage.getItem('huevify_now_playing_open') !== 'false';
        } catch {
            return true;
        }
    });

    const setNowPlayingOpenPersisted = (next: boolean) => {
        setIsNowPlayingOpen(next);
        try {
            localStorage.setItem('huevify_now_playing_open', String(next));
        } catch {
            // ignore storage errors
        }
    };

    if (!currentUser) {
        return <Auth />;
    }

    return (
        <div className="flex flex-col h-screen w-full bg-black text-white font-sans overflow-hidden relative">
          {/* Gentle falling snow across Huevify background */}
          {isNewYearEnabled && <SnowfallOverlay />}

          {/* Main workspace: Sidebar + Main Content + Now Playing Sidebar */}
          <div className="flex-1 flex min-h-0 w-full overflow-hidden relative">
            <Sidebar />
            <main className="flex-1 min-w-0 flex flex-col h-full overflow-hidden relative">
               <div className="h-16 w-full absolute top-0 left-0 bg-gradient-to-b from-black/20 to-transparent z-20 pointer-events-none" />
               <MainView />
               <MobileNav />
            </main>
            <NowPlayingSidebar
              isOpen={isNowPlayingOpen}
              onClose={() => setNowPlayingOpenPersisted(false)}
            />
          </div>
          
          {/* Player bar */}
          <Player
            isNowPlayingOpen={isNowPlayingOpen}
            onToggleNowPlaying={() => setNowPlayingOpenPersisted(!isNowPlayingOpen)}
          />

          {/* Modals and Overlays moved outside of main to ensure correct stacking context */}
          {view.type === 'WRAPPED_2026' && <Wrapped2026Experience />}
          <FullScreenPlayer />
          <FullScreenLyrics />
          <CreatePlaylistModal />
          <AddToPlaylistModal />
          <DeletePlaylistModal />
          <ProfileModal />
          <QueueModal />
          <ArtistHub />
          <ShareModal />
          <NotificationOverlay />
          <NewYearWelcomeModal />
          <UserVerificationPromptModal />
          <UserVerificationModal />
          <StreamRestrictionModal />
        </div>
    );
};

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <AppContent />
      </StoreProvider>
    </ErrorBoundary>
  );
}
