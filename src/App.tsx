import { useState } from 'react';
import {
  Heart,
  Home,
  MessageCircle,
  User,
} from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthScreen } from './components/AuthScreen';
import { CoinSellerAgentView } from './components/CoinSellerAgentView';
import { CpStarView } from './components/CpStarView';
import { DailyCheckInModal } from './components/DailyCheckInModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GiftPickerModal } from './components/GiftPickerModal';
import { GiftStageOverlay } from './components/GiftStage';
import { GlobalSlideBanner } from './components/GlobalSlideBanner';
import { HomeAndDiscover } from './components/HomeAndDiscover';
import { HostEarningsView } from './components/HostEarningsView';
import { LiveRoomsView } from './components/LiveRoomsView';
import { MessagesView } from './components/MessagesView';
import { NoticeView } from './components/NoticeView';
import { NotificationsView, ProfileView } from './components/ProfileAndNotifications';
import { ProfileSetupModal } from './components/ProfileSetupModal';
import { RankingView } from './components/RankingView';
import { ReportModal } from './components/ReportModal';
import { InviteView, StoreAndSvipView } from './components/StoreAndSvipView';
import { ActiveCallModal, IncomingCallOverlay } from './components/VideoCallModal';
import { WalletView } from './components/WalletView';
import { AppProvider, useApp } from './contexts/AppContext';
import type { AppTab, ProfileDoc, RoomDoc } from './lib/types';

function MainShell() {
  const {
    authReady,
    firebaseUser,
    userDoc,
    unreadNotifCount,
    activeGift,
    setActiveGift,
    activeGlobalSlide,
    dismissGlobalSlide,
    toast,
  } = useApp();

  const [tab, setTab] = useState<AppTab>('home');
  const [storeInitialTab, setStoreInitialTab] = useState<'frames' | 'entries' | 'svip' | 'backpack'>('frames');
  const [roomCreateMode, setRoomCreateMode] = useState<'party' | 'live' | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showDailyCheckIn, setShowDailyCheckIn] = useState(false);
  const [chatTarget, setChatTarget] = useState<ProfileDoc | null>(null);
  const [roomTarget, setRoomTarget] = useState<RoomDoc | null>(null);
  const [giftTarget, setGiftTarget] = useState<{
    uid: string;
    name: string;
    roomId?: string;
  } | null>(null);
  const [reportTarget, setReportTarget] = useState<{
    userId?: string;
    roomId?: string;
    label: string;
  } | null>(null);

  const needsOnboarding = Boolean(firebaseUser && userDoc && !userDoc.profileCompleted);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0b0618]">
        <div className="text-center">
          <p className="font-display text-2xl font-bold bg-gradient-to-r from-sky-400 via-purple-400 to-pink-500 bg-clip-text text-transparent">
            HUMSAFAR
          </p>
          <p className="mt-2 text-xs text-slate-400">Connecting...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <>
        <AuthScreen />
        {toast && (
          <div
            role="status"
            className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl text-xs font-medium shadow-lg text-white ${
              toast.tone === 'error'
                ? 'bg-rose-600'
                : toast.tone === 'success'
                ? 'bg-emerald-700'
                : 'bg-slate-900'
            }`}
          >
            {toast.text}
          </div>
        )}
      </>
    );
  }

  if (userDoc?.isBanned) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0b0618] p-6">
        <div className="max-w-md rounded-2xl border border-rose-500/40 bg-[#1a102e] p-8 text-center text-white">
          <h1 className="font-display text-xl font-bold text-rose-400">Account Suspended</h1>
          <p className="mt-2 text-sm text-slate-300">
            Your HUMSAFAR account has been restricted by moderation for violating community
            guidelines.
          </p>
        </div>
      </div>
    );
  }

  const handleOpenChat = (peer: ProfileDoc) => {
    setChatTarget(peer);
    setTab('messages');
  };

  const handleJoinRoom = (room: RoomDoc) => {
    setRoomTarget(room);
    setTab('live');
  };

  const handleOpenCreateRoom = (createMode: 'party' | 'live') => {
    setRoomCreateMode(createMode);
    setTab('live');
  };

  return (
    <div dir="ltr" className="min-h-screen bg-[#0b0618] text-white flex flex-col text-left">
      {/* Main Content — no global top DP/coin/HUMSAFAR header on any dashboard */}
      <main
        className={`flex-1 w-full mx-auto pb-16 md:pb-8 ${
          tab === 'messages'
            ? 'max-w-7xl px-0 sm:px-4 py-0 sm:py-3'
            : tab === 'home'
            ? 'max-w-xl md:max-w-4xl px-3 sm:px-5 pt-2.5 pb-20'
            : tab === 'profile'
            ? 'max-w-md md:max-w-lg px-3 sm:px-5 py-3 sm:py-4'
            : tab === 'live' || tab === 'discover'
            ? 'max-w-7xl px-3 sm:px-5 pt-2.5 pb-20'
            : 'max-w-7xl px-3 sm:px-5 py-3 sm:py-4'
        }`}
      >
        {(tab === 'home' || tab === 'discover') && (
          <HomeAndDiscover
            mode={tab}
            onNavigate={setTab}
            onOpenChat={handleOpenChat}
            onOpenGift={(peer) => setGiftTarget(peer)}
            onOpenReport={(target) => setReportTarget(target)}
            onJoinRoom={handleJoinRoom}
            onOpenCreateRoom={handleOpenCreateRoom}
            onOpenDailyCheckIn={() => setShowDailyCheckIn(true)}
          />
        )}

        {tab === 'live' && (
          <LiveRoomsView
            initialRoom={roomTarget}
            onClearInitialRoom={() => setRoomTarget(null)}
            initialCreateMode={roomCreateMode}
            onClearInitialCreateMode={() => setRoomCreateMode(null)}
            onOpenGift={(peer) => setGiftTarget(peer)}
            onOpenReport={(target) => setReportTarget(target)}
            onOpenChat={handleOpenChat}
            onNavigate={setTab}
            onOpenDailyCheckIn={() => setShowDailyCheckIn(true)}
          />
        )}

        {tab === 'store' && (
          <StoreAndSvipView initialTab={storeInitialTab} onOpenWallet={() => setTab('wallet')} />
        )}

        {tab === 'svip' && (
          <StoreAndSvipView initialTab="svip" onOpenWallet={() => setTab('wallet')} />
        )}

        {tab === 'invite' && <InviteView onBack={() => setTab('profile')} />}

        {tab === 'messages' && (
          <div className="min-h-[calc(100vh-3.5rem)] sm:min-h-[78vh] sm:rounded-3xl bg-white text-slate-900 overflow-hidden sm:p-2">
            <MessagesView
              initialPeer={chatTarget}
              onClearInitialPeer={() => setChatTarget(null)}
              onOpenGift={(peer) => setGiftTarget(peer)}
              onOpenReport={(target) => setReportTarget(target)}
              onNavigate={setTab}
            />
          </div>
        )}

        {tab === 'ranking' && <RankingView onBack={() => setTab('home')} />}

        {tab === 'notice' && <NoticeView onBack={() => setTab('home')} />}

        {tab === 'cp' && <CpStarView onBack={() => setTab('home')} />}

        {tab === 'wallet' && (
          <div className="max-w-md md:max-w-lg mx-auto rounded-3xl overflow-hidden bg-[#130a26] text-white border border-white/10 shadow-2xl">
            <WalletView
              onBack={() => setTab('profile')}
              onOpenSellers={() => setTab('sellers')}
              onFileDispute={() =>
                setReportTarget({ label: 'Recharge Order Dispute' })
              }
            />
          </div>
        )}

        {tab === 'sellers' && (
          <div className="max-w-md md:max-w-xl mx-auto rounded-3xl overflow-hidden bg-[#130a26] text-white border border-white/10 shadow-2xl">
            <CoinSellerAgentView
              onBack={() => setTab('profile')}
              onOpenChat={handleOpenChat}
            />
          </div>
        )}

        {tab === 'host' && (
          <div className="max-w-4xl mx-auto">
            <HostEarningsView />
          </div>
        )}

        {tab === 'notifications' && <NotificationsView />}

        {tab === 'profile' && (
          <ProfileView
            onEdit={() => setShowProfileModal(true)}
            onNavigate={(nextTab) => {
              if (nextTab === 'store') setStoreInitialTab('frames');
              setTab(nextTab);
            }}
            onOpenBackpack={() => {
              setStoreInitialTab('backpack');
              setTab('store');
            }}
          />
        )}

        {tab === 'admin' && (
          <div className="rounded-3xl bg-[#130a26] text-white border border-white/10 p-3 sm:p-5 shadow-2xl">
            <AdminDashboard onBack={() => setTab('profile')} />
          </div>
        )}
      </main>

      {/* Mobile Bottom Nav (Clean LTR: Home | Live Room | Inbox | Profile) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#0d071d]/95 backdrop-blur-md border-t border-white/10 pb-safe">
        <div className="grid grid-cols-4 h-14 items-center">
          {(
            [
              ['home', Home, 'Home'],
              ['discover', Heart, 'Live Room'],
              ['messages', MessageCircle, 'Inbox'],
              ['profile', User, 'Profile'],
            ] as const
          ).map(([key, Icon, label]) => {
            const active =
              tab === key ||
              (key === 'home' && tab === 'live') ||
              (key === 'profile' && (tab === 'store' || tab === 'svip' || tab === 'invite' || tab === 'wallet' || tab === 'sellers' || tab === 'host' || tab === 'admin'));
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`relative flex flex-col items-center justify-center h-full cursor-pointer ${
                  active ? 'text-pink-400' : 'text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium mt-1">{label}</span>
                {key === 'messages' && unreadNotifCount > 0 && (
                  <span className="absolute top-2.5 right-6 w-2 h-2 rounded-full bg-pink-500" />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals & Real-Time Overlays */}
      {needsOnboarding && <ProfileSetupModal isOnboarding onClose={() => {}} />}
      {showProfileModal && !needsOnboarding && (
        <ProfileSetupModal onClose={() => setShowProfileModal(false)} />
      )}
      {giftTarget && (
        <GiftPickerModal
          receiverId={giftTarget.uid}
          receiverName={giftTarget.name}
          roomId={giftTarget.roomId}
          onClose={() => setGiftTarget(null)}
          onOpenWallet={() => setTab('wallet')}
        />
      )}
      {reportTarget && (
        <ReportModal
          targetUserId={reportTarget.userId}
          targetRoomId={reportTarget.roomId}
          targetLabel={reportTarget.label}
          onClose={() => setReportTarget(null)}
        />
      )}

      <IncomingCallOverlay />
      <ActiveCallModal onReport={(target) => setReportTarget(target)} />
      <GiftStageOverlay gift={activeGift} onDone={() => setActiveGift(null)} />
      <GlobalSlideBanner slide={activeGlobalSlide} onDone={dismissGlobalSlide} />
      {showDailyCheckIn && <DailyCheckInModal onClose={() => setShowDailyCheckIn(false)} />}

      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 px-4 py-3 rounded-xl text-xs font-medium shadow-lg text-white max-w-sm ${
            toast.tone === 'error'
              ? 'bg-rose-600'
              : toast.tone === 'success'
              ? 'bg-emerald-700'
              : 'bg-slate-900'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <MainShell />
      </AppProvider>
    </ErrorBoundary>
  );
}
