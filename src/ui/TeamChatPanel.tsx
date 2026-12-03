import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, X } from 'lucide-react';
import { useTeamStore } from '../auth/useTeamStore';

export const TeamChatPanel: React.FC = () => {
  const open = useTeamStore((s) => s.showChat);
  const setOpen = useTeamStore((s) => s.setShowChat);
  const messages = useTeamStore((s) => s.messages);
  const sendMessage = useTeamStore((s) => s.sendMessage);
  const session = useTeamStore((s) => s.session);
  const teams = useTeamStore((s) => s.teams);
  const activeTeamId = useTeamStore((s) => s.activeTeamId);
  const onlineUserIds = useTeamStore((s) => s.onlineUserIds);

  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);
  const team = teams.find((t) => t.id === activeTeamId) ?? null;

  useEffect(() => {
    if (open && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [open, messages.length]);

  if (!open) return null;

  return (
    <div className="fixed bottom-3 right-3 z-40 w-[330px] max-w-[92vw] h-[400px] rounded-xl bg-ide-panel border border-ide-border shadow-2xl flex flex-col overflow-hidden">
      <div className="px-3 py-2 border-b border-ide-border flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <MessageSquare className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span className="text-xs font-bold text-slate-100 truncate">
            {team ? team.name : 'Team'} Chat
          </span>
          <span className="text-[10px] text-emerald-400 shrink-0">
            {onlineUserIds.length} online
          </span>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="p-1 rounded hover:bg-ide-hover text-slate-400"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div ref={listRef} className="flex-1 overflow-y-auto p-2 space-y-2">
        {messages.length === 0 ? (
          <p className="text-[11px] text-slate-500 p-2 leading-relaxed">
            No messages yet. Share PID gains, ask for a code review, or coordinate run order with
            your teammates — messages arrive live.
          </p>
        ) : null}
        {messages.map((message) => {
          const mine = message.user_id === session?.user.id;
          return (
            <div key={message.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] rounded-lg px-2 py-1.5 text-[11px] leading-relaxed ${
                  mine
                    ? 'bg-amber-500/20 border border-amber-500/40 text-amber-100'
                    : 'bg-ide-surface border border-ide-border text-slate-200'
                }`}
              >
                {!mine ? (
                  <div className="text-[10px] font-bold text-cyan-300 mb-0.5">
                    {message.profiles?.display_name || 'Teammate'}
                  </div>
                ) : null}
                <div className="whitespace-pre-wrap break-words">{message.content}</div>
                <div className="text-[9px] text-slate-500 mt-0.5 text-right">
                  {new Date(message.created_at).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <form
        onSubmit={async (ev) => {
          ev.preventDefault();
          if (!text.trim()) return;
          const value = text;
          setText('');
          await sendMessage(value);
        }}
        className="p-2 border-t border-ide-border flex items-center gap-1.5 shrink-0"
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={team ? 'Message your team…' : 'Join a team to chat'}
          disabled={!team}
          className="flex-1 min-w-0 px-2 py-1.5 rounded bg-ide-bg border border-ide-border text-[11px] disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!team || !text.trim()}
          className="p-1.5 rounded bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
};
