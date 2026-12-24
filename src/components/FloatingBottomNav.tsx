import { Heart, Home, Store, User } from 'lucide-react';

export type NavTab = 'home' | 'chat' | 'thread' | 'profile';

interface FloatingBottomNavProps {
  activeTab: NavTab;
  onChange: (tab: NavTab) => void;
  unreadCount?: number;
  className?: string;
}

const NAV_ITEMS: {
  id: NavTab;
  label: string;
  Icon: typeof Home;
}[] = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'chat', label: 'chat', Icon: Store },
  { id: 'thread', label: 'thread', Icon: Heart },
  { id: 'profile', label: 'Profile', Icon: User },
];

export function FloatingBottomNav({
  activeTab,
  onChange,
  unreadCount = 0,
  className = '',
}: FloatingBottomNavProps) {
  return (
    <div
      className={`pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-4 ${className}`}
    >
      <nav
        aria-label="Primary navigation"
        className="pointer-events-auto w-full max-w-[396px] rounded-full bg-white dark:bg-[#182229] px-3 py-2 shadow-[0_12px_32px_rgba(15,23,42,0.10),0_2px_8px_rgba(15,23,42,0.06)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.45)] border border-black/[0.04] dark:border-white/[0.08]"
      >
        <div className="grid grid-cols-4 items-center">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChange(id)}
                aria-current={isActive ? 'page' : undefined}
                className="group flex flex-col items-center justify-center gap-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20 dark:focus-visible:ring-white/30 rounded-2xl"
              >
                <span
                  className={`relative flex items-center justify-center h-8 px-4 rounded-full transition-colors duration-150 ${
                    isActive
                      ? 'bg-[#ECEEF1] dark:bg-white/15'
                      : 'bg-transparent group-hover:bg-[#F5F6F8] dark:group-hover:bg-white/[0.07]'
                  }`}
                >
                  <Icon
                    className="h-[20px] w-[20px] text-[#111111] dark:text-[#F3F4F6]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  {id === 'chat' && unreadCount > 0 && (
                    <span className="absolute -top-0.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#111111] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-[10px] font-semibold tabular-nums flex items-center justify-center leading-none">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </span>
                <span
                  className={`text-[11px] leading-none font-sans tracking-[-0.01em] whitespace-nowrap ${
                    isActive
                      ? 'font-medium text-[#1F2937] dark:text-[#F3F4F6]'
                      : 'font-normal text-[#4B5563] dark:text-[#9CA3AF]'
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
