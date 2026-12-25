import { Camera, Hash, Home, MessageSquare, User } from 'lucide-react';

export type NavTab = 'home' | 'chat' | 'thread' | 'profile';

interface FloatingBottomNavProps {
  activeTab: NavTab;
  onChange: (tab: NavTab) => void;
  onOpenCamera?: () => void;
  unreadCount?: number;
  className?: string;
}

const LEFT_ITEMS: {
  id: NavTab;
  label: string;
  Icon: typeof Home;
}[] = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'chat', label: 'Chats', Icon: MessageSquare },
];

const RIGHT_ITEMS: {
  id: NavTab;
  label: string;
  Icon: typeof Home;
}[] = [
  { id: 'thread', label: 'Threads', Icon: Hash },
  { id: 'profile', label: 'Profile', Icon: User },
];

export function FloatingBottomNav({
  activeTab,
  onChange,
  onOpenCamera,
  unreadCount = 0,
  className = '',
}: FloatingBottomNavProps) {
  const renderNavItem = ({
    id,
    label,
    Icon,
  }: {
    id: NavTab;
    label: string;
    Icon: typeof Home;
  }) => {
    const isActive = activeTab === id;
    return (
      <button
        key={id}
        type="button"
        onClick={() => onChange(id)}
        aria-current={isActive ? 'page' : undefined}
        className="group flex flex-col items-center justify-center gap-1 py-1 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7]/40 dark:focus-visible:ring-[#00F2FE]/40 transition-transform active:scale-95"
      >
        <span
          className={`relative flex items-center justify-center h-8 px-3.5 rounded-xl transition-colors duration-150 ${
            isActive
              ? 'bg-[#0284C7]/10 dark:bg-[#00F2FE]/12 text-[#0284C7] dark:text-[#00F2FE]'
              : 'text-[#57606A] dark:text-[#8B949E] group-hover:text-[#0D1117] dark:group-hover:text-[#F0F6FC] group-hover:bg-black/[0.04] dark:group-hover:bg-white/[0.05]'
          }`}
        >
          <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
          {id === 'chat' && unreadCount > 0 && (
            <span className="absolute -top-0.5 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#0284C7] dark:bg-[#00F2FE] text-white dark:text-[#0D1117] text-[10px] font-semibold tabular-nums flex items-center justify-center leading-none">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </span>
        <span
          className={`text-[10.5px] leading-none font-sans tracking-[-0.01em] whitespace-nowrap transition-colors ${
            isActive
              ? 'font-medium text-[#0D1117] dark:text-[#F0F6FC]'
              : 'font-normal text-[#6E7781] dark:text-[#8B949E]'
          }`}
        >
          {label}
        </span>
      </button>
    );
  };

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4 ${className}`}
    >
      <nav
        aria-label="Primary navigation"
        className="pointer-events-auto w-full max-w-[408px] rounded-2xl bg-white/90 dark:bg-[#161B22]/90 backdrop-blur-xl px-2 py-1.5 shadow-[0_8px_30px_rgba(0,0,0,0.12)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.55)] border border-black/[0.07] dark:border-white/[0.08]"
      >
        <div className="grid grid-cols-5 items-center">
          {LEFT_ITEMS.map(renderNavItem)}

          <button
            type="button"
            onClick={onOpenCamera}
            aria-label="Open Snap camera"
            title="Open Snap camera"
            className="group flex flex-col items-center justify-center gap-1 py-1 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00F2FE]/50 transition-transform active:scale-95"
          >
            <span className="flex items-center justify-center h-9 w-9 rounded-xl bg-[#0D1117] dark:bg-[#00F2FE] text-[#00F2FE] dark:text-[#0D1117] ring-1 ring-black/10 dark:ring-[#00F2FE]/30 shadow-sm group-hover:opacity-90 transition-opacity">
              <Camera className="h-[18px] w-[18px]" strokeWidth={1.9} aria-hidden="true" />
            </span>
            <span className="text-[10.5px] leading-none font-medium text-[#0D1117] dark:text-[#F0F6FC] whitespace-nowrap">
              Snap
            </span>
          </button>

          {RIGHT_ITEMS.map(renderNavItem)}
        </div>
      </nav>
    </div>
  );
}
