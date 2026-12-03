import React, { useEffect, useState } from 'react';
import {
  Check,
  CloudUpload,
  Copy,
  Crown,
  LogOut,
  Plus,
  RefreshCw,
  Trash2,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { useTeamStore } from '../auth/useTeamStore';
import { useProjectStore } from '../projects/useProjectStore';

export const TeamDashboardModal: React.FC = () => {
  const open = useTeamStore((s) => s.showDashboard);
  const setOpen = useTeamStore((s) => s.setShowDashboard);

  const teams = useTeamStore((s) => s.teams);
  const activeTeamId = useTeamStore((s) => s.activeTeamId);
  const members = useTeamStore((s) => s.members);
  const onlineUserIds = useTeamStore((s) => s.onlineUserIds);
  const session = useTeamStore((s) => s.session);
  const profile = useTeamStore((s) => s.profile);
  const syncing = useTeamStore((s) => s.syncing);
  const lastPushedAt = useTeamStore((s) => s.lastPushedAt);
  const syncProjectToTeam = useTeamStore((s) => s.syncProjectToTeam);
  const error = useTeamStore((s) => s.authError);

  const setActiveTeam = useTeamStore((s) => s.setActiveTeam);
  const createTeam = useTeamStore((s) => s.createTeam);
  const joinTeam = useTeamStore((s) => s.joinTeam);
  const updateTeam = useTeamStore((s) => s.updateTeam);
  const rotateInviteCode = useTeamStore((s) => s.rotateInviteCode);
  const removeMember = useTeamStore((s) => s.removeMember);
  const signOut = useTeamStore((s) => s.signOut);

  const activeTeam = teams.find((t) => t.id === activeTeamId) ?? null;
  const myRole = members.find((m) => m.user_id === session?.user.id)?.role ?? 'member';
  const isCaptain = myRole === 'captain';

  const [newName, setNewName] = useState('');
  const [newCompetition, setNewCompetition] = useState('Robotics for Bulgaria 2026/2027');
  const [joinCode, setJoinCode] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [copied, setCopied] = useState(false);
  const [draft, setDraft] = useState({ name: '', competition: '', description: '' });

  useEffect(() => {
    if (activeTeam) {
      setDraft({
        name: activeTeam.name,
        competition: activeTeam.competition ?? '',
        description: activeTeam.description ?? '',
      });
    }
  }, [activeTeam?.id, activeTeam?.name, activeTeam?.competition, activeTeam?.description]);

  if (!open) return null;

  const copyCode = async () => {
    if (!activeTeam) return;
    try {
      await navigator.clipboard.writeText(activeTeam.invite_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-4xl max-h-[85vh] rounded-2xl bg-ide-panel border border-ide-border shadow-2xl flex overflow-hidden">
        {/* TEAM LIST */}
        <aside className="w-64 shrink-0 border-r border-ide-border flex flex-col bg-ide-bg">
          <div className="px-3 py-2.5 border-b border-ide-border flex items-center justify-between">
            <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-amber-400" /> My Teams
            </span>
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              title="Create a new team"
              className="p-1 rounded hover:bg-ide-hover text-amber-400"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
            {teams.length === 0 ? (
              <p className="p-2 text-[11px] text-slate-500">
                No teams yet. Create one, or join with an 8-character invite code.
              </p>
            ) : null}
            {teams.map((team) => (
              <button
                key={team.id}
                type="button"
                onClick={() => void setActiveTeam(team.id)}
                className={`w-full text-left px-2 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                  team.id === activeTeamId
                    ? 'bg-ide-surface text-amber-300 border border-amber-500/40'
                    : 'text-slate-300 hover:bg-ide-hover border border-transparent'
                }`}
              >
                <div className="truncate">{team.name}</div>
                <div className="text-[10px] text-slate-500 truncate font-normal">
                  {team.competition || 'No competition set'}
                </div>
              </button>
            ))}
          </div>

          <div className="p-2 border-t border-ide-border space-y-1.5">
            <div className="flex items-center gap-1">
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={8}
                placeholder="INVITE CODE"
                className="flex-1 min-w-0 px-2 py-1.5 rounded bg-ide-surface border border-ide-border text-[11px] font-mono tracking-widest text-slate-100"
              />
              <button
                type="button"
                onClick={async () => {
                  if (await joinTeam(joinCode)) setJoinCode('');
                }}
                className="px-2 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-bold"
              >
                Join
              </button>
            </div>
            <div className="flex items-center justify-between text-[10px] text-slate-500">
              <span className="truncate">{profile?.display_name ?? session?.user.email}</span>
              <button
                type="button"
                onClick={() => void signOut()}
                title="Sign out"
                className="p-1 rounded hover:bg-ide-hover text-slate-400 hover:text-red-400"
              >
                <LogOut className="w-3 h-3" />
              </button>
            </div>
          </div>
        </aside>

        {/* TEAM DETAIL */}
        <section className="flex-1 min-w-0 flex flex-col">
          <div className="px-4 py-2.5 border-b border-ide-border flex items-center justify-between">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-100 truncate">
                {activeTeam ? activeTeam.name : 'Team Dashboard'}
              </h2>
              <p className="text-[10px] text-slate-500">
                {syncing ? 'Syncing project…' : activeTeam ? 'Live sync active' : 'Create or join a team'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 rounded hover:bg-ide-hover text-slate-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {error ? (
              <div className="p-2 rounded bg-red-950/50 border border-red-500/40 text-[11px] text-red-300">
                {error}
              </div>
            ) : null}

            {showCreate || !activeTeam ? (
              <div className="p-3 rounded-xl bg-ide-bg border border-ide-border space-y-2">
                <div className="text-xs font-bold text-slate-200">Create a team</div>
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Team name (e.g. RoboVarna)"
                  className="w-full px-2.5 py-1.5 rounded bg-ide-surface border border-ide-border text-xs"
                />
                <input
                  value={newCompetition}
                  onChange={(e) => setNewCompetition(e.target.value)}
                  placeholder="Competition"
                  className="w-full px-2.5 py-1.5 rounded bg-ide-surface border border-ide-border text-xs"
                />
                <button
                  type="button"
                  disabled={newName.trim().length < 2}
                  onClick={async () => {
                    if (await createTeam(newName, newCompetition, '')) {
                      setNewName('');
                      setShowCreate(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-xs font-bold"
                >
                  Create team
                </button>
              </div>
            ) : null}

            {activeTeam ? (
              <>
                <div className="p-3 rounded-xl bg-ide-bg border border-ide-border space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-200">Team profile</span>
                    {isCaptain ? (
                      <button
                        type="button"
                        onClick={() =>
                          void updateTeam({
                            name: draft.name,
                            competition: draft.competition,
                            description: draft.description,
                          })
                        }
                        className="px-2 py-1 rounded bg-ide-surface hover:bg-ide-hover border border-ide-border text-[11px] font-semibold text-emerald-300"
                      >
                        Save
                      </button>
                    ) : null}
                  </div>
                  <input
                    value={draft.name}
                    disabled={!isCaptain}
                    onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded bg-ide-surface border border-ide-border text-xs disabled:opacity-60"
                  />
                  <input
                    value={draft.competition}
                    disabled={!isCaptain}
                    onChange={(e) => setDraft((d) => ({ ...d, competition: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded bg-ide-surface border border-ide-border text-xs disabled:opacity-60"
                  />
                  <textarea
                    value={draft.description}
                    disabled={!isCaptain}
                    onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                    rows={4}
                    placeholder="Team bio, robot strategy, division…"
                    className="w-full px-2.5 py-1.5 rounded bg-ide-surface border border-ide-border text-xs resize-none disabled:opacity-60"
                  />
                  <p className="text-[10px] text-slate-500">
                    Only captains can edit team settings (enforced by RLS).
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-ide-bg border border-ide-border space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-200">
                      Local project → team cloud
                    </span>
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={() =>
                        syncProjectToTeam(useProjectStore.getState().getActiveProject(), true)
                      }
                      className="flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-semibold"
                    >
                      <CloudUpload className="w-3 h-3" />
                      {syncing ? 'Syncing…' : 'Sync Local Project to Team Cloud'}
                    </button>
                  </div>
                  <p className="text-[10px] text-slate-500 leading-relaxed">
                    Uploads the project open on this PC (field, props, robot, attachments, scripts)
                    for your teammates. Your local copy in IndexedDB is never deleted or
                    overwritten by signing in or out.
                  </p>
                  <p className="text-[10px] text-slate-400 font-mono">
                    {lastPushedAt
                      ? `Last synced ${new Date(lastPushedAt).toLocaleTimeString()}`
                      : 'Not synced in this session'}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-ide-bg border border-ide-border space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-200">Invite code</span>
                    {isCaptain ? (
                      <button
                        type="button"
                        onClick={() => void rotateInviteCode()}
                        title="Generate a new 8-character code (old code stops working)"
                        className="flex items-center gap-1 px-2 py-1 rounded bg-ide-surface hover:bg-ide-hover border border-ide-border text-[11px] text-amber-300 font-semibold"
                      >
                        <RefreshCw className="w-3 h-3" /> Regenerate
                      </button>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="px-3 py-1.5 rounded bg-ide-surface border border-ide-border font-mono text-base tracking-[0.35em] text-amber-300">
                      {activeTeam.invite_code}
                    </code>
                    <button
                      type="button"
                      onClick={() => void copyCode()}
                      className="p-1.5 rounded bg-ide-surface hover:bg-ide-hover border border-ide-border text-slate-300"
                      title="Copy invite code"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Teammates join with this code — the teams table is never readable by outsiders.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-ide-bg border border-ide-border">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-slate-200">
                      Members ({members.length})
                    </span>
                    <span className="text-[10px] text-emerald-400">
                      {onlineUserIds.length} online
                    </span>
                  </div>
                  <div className="space-y-1">
                    {members.map((member) => {
                      const online = onlineUserIds.includes(member.user_id);
                      const isMe = member.user_id === session?.user.id;
                      return (
                        <div
                          key={member.user_id}
                          className="flex items-center gap-2 px-2 py-1.5 rounded bg-ide-surface border border-ide-border"
                        >
                          <span
                            className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-slate-950 shrink-0"
                            style={{ background: member.profiles?.avatar_color || '#f59e0b' }}
                          >
                            {(member.profiles?.display_name || '?').slice(0, 1).toUpperCase()}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-semibold text-slate-200 truncate">
                              {member.profiles?.display_name || 'Teammate'}
                              {isMe ? ' (you)' : ''}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">
                              @{member.profiles?.username || 'unknown'}
                            </div>
                          </div>
                          {member.role === 'captain' ? (
                            <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          ) : (
                            <span className="text-[10px] text-slate-500">member</span>
                          )}
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              online ? 'bg-emerald-400' : 'bg-slate-600'
                            }`}
                            title={online ? 'Online' : 'Offline'}
                          />
                          {isCaptain && !isMe ? (
                            <button
                              type="button"
                              onClick={() => void removeMember(member.user_id)}
                              title="Remove from team"
                              className="p-1 rounded hover:bg-red-950/60 text-slate-500 hover:text-red-400"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                            </button>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-2 text-[10px] text-slate-500">
                  <Trash2 className="w-3 h-3" />
                  Deleting a team removes its projects and files — captain only, enforced by RLS.
                </div>
              </>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
};
