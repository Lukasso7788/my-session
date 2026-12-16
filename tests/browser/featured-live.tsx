import './profile-page-auth';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import SessionCard from '../../src/components/SessionCard';
import UnifiedSessionsLayout from '../../src/components/UnifiedSessionsLayout';
import { pickFeaturedLiveSession } from '../../src/lib/featuredLiveSession';
import '../../src/index.css';

const now = Date.now();
const sessions = [
  { id: 'preview-quiet', title: 'Afternoon Deep Work', live_count: 3, offset: -20 },
  { id: 'preview-featured', title: '25/5 Pomodoro · Focus together', live_count: 8, offset: -10 },
  { id: 'preview-upcoming', title: 'Evening Focus Sprint', live_count: 0, offset: 60 },
].map((s) => ({ ...s, host_id: 'preview-host', host_name: 'Yaroslav', host_avatar_url: '/images/landing/hero-card-avatar-alex.png', session_format_type: 'group', start_time: new Date(now + s.offset * 60_000).toISOString(), duration_minutes: 120, max_participants: 16, session_bookings: [] }));
function card(session: typeof sessions[number]) {
  return <SessionCard key={session.id} session={session} userId="00000000-0000-4000-8000-000000000001" inSchedule onJoin={() => {}} onBook={() => false} onCancelBooking={() => {}} />;
}
const featured = pickFeaturedLiveSession(sessions.map((session) => ({ sessionId: session.id, startsAt: Date.parse(session.start_time), endsAt: Date.parse(session.start_time) + 120 * 60_000, online: session.live_count, session })), now);
createRoot(document.getElementById('root')!).render(<MemoryRouter>
  <header className="flex h-16 items-center justify-between border-b px-8 font-inter"><span className="text-2xl font-extrabold">MySession</span><span className="text-sm text-[#777]">Local preview · demo sessions</span></header>
  <UnifiedSessionsLayout infiniteRoomsIntro={null} alwaysOpenCards={[]} featuredLiveCard={featured && card(featured.session)} scheduledGroups={[{ key: 'today', label: 'Today', pretty: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric' }), cards: sessions.filter((s) => s.id !== featured?.sessionId).map(card) }]} dateFilter={null} liveCounts={{group:11}} blurLiveCounts={false} onSectionChange={() => {}} emptyAction={null} onDateChange={() => {}} isLoading={false} error={null} onRetry={() => {}} />
</MemoryRouter>);
