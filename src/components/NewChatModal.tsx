import { useState, type FormEvent } from 'react';
import { Check, Loader2, Search, Users, X } from 'lucide-react';
import type { ChatUser } from '../types/chat';
import { Avatar } from './Avatar';

interface NewChatModalProps {
  open: boolean;
  currentUserId: string;
  profiles: ChatUser[];
  onClose: () => void;
  onStartDirect: (userId: string) => Promise<void>;
  onCreateGroup: (title: string, description: string, participantIds: string[]) => Promise<void>;
}

export function NewChatModal({
  open,
  currentUserId,
  profiles,
  onClose,
  onStartDirect,
  onCreateGroup,
}: NewChatModalProps) {
  const [tab, setTab] = useState<'direct' | 'group'>('direct');
  const [query, setQuery] = useState('');
  const [groupTitle, setGroupTitle] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const others = profiles.filter((p) => p.id !== currentUserId);
  const q = query.trim().toLowerCase();
  const filtered = q
    ? others.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q) ||
          (p.phone || '').toLowerCase().includes(q)
      )
    : others;

  const toggleMember = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleDirect = async (targetId: string) => {
    setError(null);
    setSubmitting(true);
    try {
      await onStartDirect(targetId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open chat.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGroupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!groupTitle.trim()) {
      setError('Enter a group name.');
      return;
    }
    setSubmitting(true);
    try {
      await onCreateGroup(groupTitle.trim(), groupDesc.trim(), selectedIds);
      setGroupTitle('');
      setGroupDesc('');
      setSelectedIds([]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create group.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Start new chat"
      onClick={onClose}
    >
      <div
        className="panel-enter w-full max-w-md max-h-[82vh] flex flex-col rounded-2xl bg-white dark:bg-[#111B21] border border-[#E9EDEF] dark:border-[#222E35] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E9EDEF] dark:border-[#222E35]">
          <h2 className="font-display font-semibold text-base text-[#111B21] dark:text-[#E9EDEF]">
            New conversation
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-lg flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-[#F0F2F5] dark:hover:bg-[#202C33] transition-colors"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-5 pt-3 border-b border-[#E9EDEF] dark:border-[#222E35] flex items-center gap-6">
          <button
            type="button"
            onClick={() => {
              setTab('direct');
              setError(null);
            }}
            className={`pb-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              tab === 'direct'
                ? 'border-[#008069] dark:border-[#00A884] text-[#008069] dark:text-[#00A884]'
                : 'border-transparent text-[#667781] dark:text-[#8696A0]'
            }`}
          >
            Direct message
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('group');
              setError(null);
            }}
            className={`pb-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              tab === 'group'
                ? 'border-[#008069] dark:border-[#00A884] text-[#008069] dark:text-[#00A884]'
                : 'border-transparent text-[#667781] dark:text-[#8696A0]'
            }`}
          >
            New group
          </button>
        </div>

        {tab === 'group' && (
          <form onSubmit={handleGroupSubmit} className="p-5 border-b border-[#E9EDEF] dark:border-[#222E35] space-y-3">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-full bg-[#008069]/12 dark:bg-[#00A884]/15 text-[#008069] dark:text-[#00A884] flex items-center justify-center shrink-0">
                <Users className="h-5 w-5" />
              </div>
              <input
                type="text"
                required
                value={groupTitle}
                onChange={(e) => setGroupTitle(e.target.value)}
                placeholder="Group name"
                className="flex-1 px-3 py-2 text-sm rounded-lg bg-[#F0F2F5] dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] outline-none focus:ring-1 focus:ring-[#008069] dark:focus:ring-[#00A884]"
              />
            </div>
            <input
              type="text"
              value={groupDesc}
              onChange={(e) => setGroupDesc(e.target.value)}
              placeholder="Optional description"
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#F0F2F5] dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] outline-none focus:ring-1 focus:ring-[#008069] dark:focus:ring-[#00A884]"
            />
            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-[#667781] dark:text-[#8696A0] tabular-nums">
                {selectedIds.length} member{selectedIds.length === 1 ? '' : 's'} selected
              </span>
              <button
                type="submit"
                disabled={submitting || !groupTitle.trim()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#008069] hover:bg-[#016D59] dark:bg-[#00A884] dark:hover:bg-[#06CF9C] text-white dark:text-[#0B141A] disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Create group
              </button>
            </div>
          </form>
        )}

        <div className="px-5 py-3 border-b border-[#E9EDEF] dark:border-[#222E35]">
          <div className="relative">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#667781] dark:text-[#8696A0]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, mobile number, or email"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-[#F0F2F5] dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] placeholder-[#667781] dark:placeholder-[#8696A0] outline-none"
            />
          </div>
        </div>

        {error && (
          <div className="px-5 pt-3 text-xs text-red-600 dark:text-red-400">{error}</div>
        )}

        <div className="flex-1 overflow-y-auto relay-scroll divide-y divide-[#F0F2F5] dark:divide-[#1E2A31]">
          {filtered.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
                {others.length === 0 ? 'No other users yet' : 'No matching contacts'}
              </p>
              <p className="text-xs text-[#667781] dark:text-[#8696A0] leading-relaxed">
                {others.length === 0
                  ? 'Open this app in another browser tab or sign up a second account to start messaging in real time.'
                  : 'Try searching a different name or email address.'}
              </p>
              {tab === 'direct' && (
                <button
                  type="button"
                  onClick={() => handleDirect(currentUserId)}
                  className="mt-3 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#008069]/10 dark:bg-[#00A884]/15 text-[#008069] dark:text-[#00A884] hover:bg-[#008069]/20 transition-colors"
                >
                  Message yourself (Saved Notes)
                </button>
              )}
            </div>
          ) : (
            filtered.map((person) => {
              const selected = selectedIds.includes(person.id);
              return (
                <button
                  key={person.id}
                  type="button"
                  disabled={submitting}
                  onClick={() => (tab === 'direct' ? handleDirect(person.id) : toggleMember(person.id))}
                  className="w-full px-5 py-3 flex items-center gap-3.5 hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] transition-colors text-left"
                >
                  <Avatar
                    name={person.name}
                    seed={person.id}
                    src={person.avatarUrl}
                    size="md"
                    isOnline={person.isOnline}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                      {person.name}
                    </div>
                    <div className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                      {person.phone || person.email || person.about}
                    </div>
                  </div>
                  {tab === 'group' && (
                    <div
                      className={`h-5 w-5 rounded-full flex items-center justify-center border transition-colors ${
                        selected
                          ? 'bg-[#008069] dark:bg-[#00A884] border-[#008069] dark:border-[#00A884] text-white dark:text-[#0B141A]'
                          : 'border-[#AEB6BC] dark:border-[#4B5A63]'
                      }`}
                    >
                      {selected && <Check className="h-3 w-3" />}
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
