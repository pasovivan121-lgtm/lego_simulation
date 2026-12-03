import { create } from 'zustand';
import type { RealtimeChannel, Session } from '@supabase/supabase-js';
import {
  friendlyAuthError,
  isSupabaseConfigured,
  supabase,
  supabaseConfigProblem,
  validatePassword,
  type Profile,
  type Team,
  type TeamMemberRow,
  type TeamMessage,
} from '../lib/supabase';
import { useProjectStore } from '../projects/useProjectStore';
import { CompetitionProject } from '../projects/types';

interface RemoteProjectRow {
  id: string;
  team_id?: string;
  name?: string;
  table_config?: unknown;
  mission_models?: unknown;
  robot_config?: unknown;
  updated_at?: string;
}

interface ProjectFileRow {
  id: string;
  project_id: string;
  filename: string;
  content: string;
  updated_by: string | null;
  updated_at: string;
}

interface TeamStoreState {
  configured: boolean;
  ready: boolean;
  session: Session | null;
  profile: Profile | null;
  teams: Team[];
  activeTeamId: string | null;
  members: TeamMemberRow[];
  messages: TeamMessage[];
  onlineUserIds: string[];
  remoteProjectId: string | null;
  authLoading: boolean;
  authError: string | null;
  authNotice: string | null;
  syncing: boolean;
  showDashboard: boolean;
  showChat: boolean;
  showAuth: boolean;
  lastPushedAt: number;

  setShowDashboard: (show: boolean) => void;
  setShowChat: (show: boolean) => void;
  setShowAuth: (show: boolean) => void;

  initialize: () => Promise<void>;
  applySession: (session: Session | null) => Promise<void>;
  signIn: (email: string, password: string) => Promise<boolean>;
  signUp: (email: string, password: string, displayName: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<boolean>;
  clearAuthMessages: () => void;

  loadTeams: () => Promise<void>;
  createTeam: (name: string, competition: string, description: string) => Promise<boolean>;
  joinTeam: (code: string) => Promise<boolean>;
  updateTeam: (
    patch: Partial<Pick<Team, 'name' | 'description' | 'competition' | 'avatar_url'>>
  ) => Promise<void>;
  rotateInviteCode: () => Promise<string | null>;
  removeMember: (userId: string) => Promise<void>;
  setActiveTeam: (teamId: string | null) => Promise<void>;

  loadTeamChannel: (teamId: string) => Promise<void>;
  sendMessage: (content: string) => Promise<void>;

  syncProjectToTeam: (project: CompetitionProject, immediate?: boolean) => void;
  pullProjectFiles: () => Promise<void>;
  applyRemoteProject: (row: RemoteProjectRow) => void;
}

let realtimeChannel: RealtimeChannel | null = null;
let projectChannel: RealtimeChannel | null = null;
let authSubscription: { unsubscribe: () => void } | null = null;
let syncTimer: number | null = null;
/** Ignore realtime echoes of our own writes for this long. */
let suppressRemoteUntil = 0;

const emptyMessages: TeamMessage[] = [];

/** PostgREST may return a to-one join as an object or a single-item array. */
function firstProfile<T extends { profiles?: unknown }>(row: T): T {
  const joined = row.profiles;
  return {
    ...row,
    profiles: Array.isArray(joined) ? (joined[0] ?? null) : (joined ?? null),
  } as T;
}

export const useTeamStore = create<TeamStoreState>((set, get) => ({
  configured: isSupabaseConfigured,
  ready: false,
  session: null,
  profile: null,
  teams: [],
  activeTeamId: null,
  members: [],
  messages: emptyMessages,
  onlineUserIds: [],
  remoteProjectId: null,
  authLoading: false,
  authError: null,
  authNotice: null,
  syncing: false,
  showDashboard: false,
  showChat: false,
  showAuth: false,
  lastPushedAt: 0,

  setShowDashboard: (showDashboard) => set({ showDashboard }),
  setShowChat: (showChat) => set({ showChat }),
  setShowAuth: (showAuth) => set({ showAuth }),

  initialize: async () => {
    if (!supabase) {
      set({ configured: false, ready: true });
      return;
    }
    if (authSubscription) return;

    const { data } = await supabase.auth.getSession();
    await get().applySession(data.session ?? null);

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      void get().applySession(session);
    });
    authSubscription = sub.subscription;
  },

  applySession: async (session) => {
    set({ session, ready: true });
    if (!session?.user) {
      set({ profile: null, teams: [], activeTeamId: null, members: [], messages: emptyMessages });
      return;
    }
    if (supabase) {
      const { data } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_color, role')
        .eq('id', session.user.id)
        .maybeSingle();
      if (data) set({ profile: data as Profile });
    }
    await get().loadTeams();
  },

  signIn: async (email, password) => {
    if (!supabase) {
      console.error('[auth] signIn blocked: Supabase client is not configured.', supabaseConfigProblem);
      set({ authError: supabaseConfigProblem ?? 'Supabase is not configured in this build.' });
      return false;
    }
    set({ authLoading: true, authError: null, authNotice: null });
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    set({ authLoading: false });
    if (error) {
      console.error('[auth] signIn failed:', error.message, error);
      set({ authError: `Sign-in failed: ${error.message}` });
      return false;
    }
    if (!data.session) {
      console.error('[auth] signIn returned no session and no error.');
      set({ authError: 'Sign-in returned no session. Your email may not be confirmed.' });
      return false;
    }
    return true;
  },

  signUp: async (email, password, displayName) => {
    if (!supabase) {
      console.error('[auth] signUp blocked: Supabase client is not configured.', supabaseConfigProblem);
      set({ authError: supabaseConfigProblem ?? 'Supabase is not configured in this build.' });
      return false;
    }
    const check = validatePassword(password);
    if (!check.ok) {
      const msg = `Password needs ${check.errors.join(', ')}.`;
      console.error('[auth] signUp blocked:', msg);
      set({ authError: msg });
      return false;
    }
    set({ authLoading: true, authError: null, authNotice: null });
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { display_name: displayName.trim() || email.split('@')[0] } },
    });
    set({ authLoading: false });
    if (error) {
      console.error('[auth] signUp failed:', error.message, error);
      set({ authError: `Sign-up failed: ${error.message}` });
      return false;
    }
    if (!data.session) {
      set({
        authNotice:
          'Account created. Confirm the link we emailed you, then sign in with the same password.',
      });
    }
    return true;
  },

  signOut: async () => {
    if (!supabase) return;
    if (realtimeChannel) void supabase.removeChannel(realtimeChannel);
    if (projectChannel) void supabase.removeChannel(projectChannel);
    realtimeChannel = null;
    projectChannel = null;
    await supabase.auth.signOut();
    set({
      session: null,
      profile: null,
      teams: [],
      activeTeamId: null,
      members: [],
      messages: emptyMessages,
      onlineUserIds: [],
      remoteProjectId: null,
    });
  },

  resetPassword: async (email) => {
    if (!supabase) {
      console.error('[auth] resetPassword blocked: Supabase client is not configured.', supabaseConfigProblem);
      set({ authError: supabaseConfigProblem ?? 'Supabase is not configured in this build.' });
      return false;
    }
    set({ authLoading: true, authError: null, authNotice: null });
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/?reset=1`,
    });
    set({ authLoading: false });
    if (error) {
      console.error('[auth] resetPassword failed:', error.message, error);
      set({ authError: `Reset failed: ${error.message}` });
      return false;
    }
    set({ authNotice: 'Password reset link sent — check your inbox.' });
    return true;
  },

  clearAuthMessages: () => set({ authError: null, authNotice: null }),

  loadTeams: async () => {
    const session = get().session;
    if (!supabase || !session) return;
    const { data, error } = await supabase
      .from('team_members')
      .select('role, teams(*)')
      .eq('user_id', session.user.id);

    if (error) {
      set({ authError: error.message });
      return;
    }

    const teams = (data ?? [])
      .map((row: { teams: Team | Team[] | null }) =>
        Array.isArray(row.teams) ? row.teams[0] : row.teams
      )
      .filter(Boolean) as Team[];

    const current = get().activeTeamId;
    const activeTeamId = current && teams.some((t) => t.id === current) ? current : teams[0]?.id ?? null;

    set({ teams, activeTeamId });
    if (activeTeamId && activeTeamId !== current) await get().loadTeamChannel(activeTeamId);
    else if (activeTeamId) await get().loadTeamChannel(activeTeamId);
  },

  createTeam: async (name, competition, description) => {
    if (!supabase) return false;
    const { data, error } = await supabase.rpc('create_team', {
      p_name: name,
      p_competition: competition,
      p_description: description,
    });
    if (error) {
      set({ authError: error.message });
      return false;
    }
    await get().loadTeams();
    const created = data as Team | null;
    if (created?.id) await get().setActiveTeam(created.id);
    return true;
  },

  joinTeam: async (code) => {
    if (!supabase) return false;
    const { data, error } = await supabase.rpc('join_team_by_code', { p_code: code.trim() });
    if (error) {
      set({ authError: friendlyAuthError(error.message) });
      return false;
    }
    await get().loadTeams();
    if (typeof data === 'string') await get().setActiveTeam(data);
    return true;
  },

  updateTeam: async (patch) => {
    const { activeTeamId } = get();
    if (!supabase || !activeTeamId) return;
    const { error } = await supabase.from('teams').update(patch).eq('id', activeTeamId);
    if (error) {
      set({ authError: error.message });
      return;
    }
    set({ teams: get().teams.map((t) => (t.id === activeTeamId ? { ...t, ...patch } : t)) });
  },

  rotateInviteCode: async () => {
    const { activeTeamId } = get();
    if (!supabase || !activeTeamId) return null;
    const { data, error } = await supabase.rpc('regenerate_invite_code', { p_team: activeTeamId });
    if (error) {
      set({ authError: error.message });
      return null;
    }
    const code = String(data ?? '');
    set({ teams: get().teams.map((t) => (t.id === activeTeamId ? { ...t, invite_code: code } : t)) });
    return code;
  },

  removeMember: async (userId) => {
    const { activeTeamId } = get();
    if (!supabase || !activeTeamId) return;
    const { error } = await supabase.rpc('remove_team_member', {
      p_team: activeTeamId,
      p_user: userId,
    });
    if (error) {
      set({ authError: error.message });
      return;
    }
    set({ members: get().members.filter((m) => m.user_id !== userId) });
  },

  setActiveTeam: async (teamId) => {
    set({ activeTeamId: teamId, members: [], messages: emptyMessages, remoteProjectId: null });
    if (teamId) await get().loadTeamChannel(teamId);
  },

  loadTeamChannel: async (teamId) => {
    if (!supabase) return;
    const session = get().session;
    if (!session) return;

    const [membersRes, messagesRes] = await Promise.all([
      supabase
        .from('team_members')
        .select('team_id, user_id, role, joined_at, profiles(username, display_name, avatar_color, role)')
        .eq('team_id', teamId),
      supabase
        .from('team_messages')
        .select('id, team_id, user_id, content, created_at, profiles(username, display_name, avatar_color, role)')
        .eq('team_id', teamId)
        .order('created_at', { ascending: false })
        .limit(200),
    ]);

    const memberRows = ((membersRes.data ?? []) as unknown as TeamMemberRow[]).map(firstProfile);
    const messageRows = ((messagesRes.data ?? []) as unknown as TeamMessage[]).map(firstProfile);
    set({ members: memberRows, messages: messageRows.slice().reverse() });

    if (realtimeChannel) void supabase.removeChannel(realtimeChannel);
    realtimeChannel = supabase
      .channel(`team:${teamId}`, { config: { presence: { key: session.user.id } } })
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'team_messages', filter: `team_id=eq.${teamId}` },
        (payload) => {
          const row = payload.new as TeamMessage;
          if (get().messages.some((m) => m.id === row.id)) return;
          const author = get().members.find((m) => m.user_id === row.user_id)?.profiles ?? null;
          set({ messages: [...get().messages, { ...row, profiles: author }].slice(-200) });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'team_members', filter: `team_id=eq.${teamId}` },
        () => {
          void get().loadTeamChannel(teamId);
        }
      )
      .on('presence', { event: 'sync' }, () => {
        const state = realtimeChannel?.presenceState() ?? {};
        set({ onlineUserIds: Object.keys(state) });
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void realtimeChannel?.track({
            user_id: session.user.id,
            display_name: get().profile?.display_name ?? 'Teammate',
          });
        }
      });

    if (projectChannel) void supabase.removeChannel(projectChannel);
    projectChannel = supabase
      .channel(`team-projects:${teamId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'projects', filter: `team_id=eq.${teamId}` },
        (payload) => {
          const row = payload.new as RemoteProjectRow;
          if (row?.id) get().applyRemoteProject(row);
        }
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_files' }, () => {
        void get().pullProjectFiles();
      })
      .subscribe();

    const { data: existing } = await supabase
      .from('projects')
      .select('id')
      .eq('team_id', teamId)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (existing?.id) set({ remoteProjectId: (existing as { id: string }).id });
    await get().pullProjectFiles();
  },

  sendMessage: async (content) => {
    const { activeTeamId, session } = get();
    const text = content.trim();
    if (!supabase || !activeTeamId || !session || !text) return;
    const { error } = await supabase.from('team_messages').insert({
      team_id: activeTeamId,
      user_id: session.user.id,
      content: text.slice(0, 2000),
    });
    if (error) set({ authError: error.message });
  },

  syncProjectToTeam: (project, immediate) => {
    const { activeTeamId, session } = get();
    if (!supabase || !activeTeamId || !session) return;
    if (syncTimer) window.clearTimeout(syncTimer);

    syncTimer = window.setTimeout(async () => {
      if (!supabase) return;
      const state = get();
      if (state.activeTeamId !== activeTeamId) return;

      const payload = {
        team_id: activeTeamId,
        name: project.name,
        preset: project.templateId,
        table_config: project.table,
        mat_url: project.table.matDataUrl?.startsWith('http') ? project.table.matDataUrl : null,
        mission_models: project.missionModels,
        robot_config: {
          robots: project.robots,
          activeRobotId: project.activeRobotId,
          attachments: project.attachments ?? [],
        },
      };

      suppressRemoteUntil = Date.now() + 2500;
      set({ syncing: true });

      let projectRowId = state.remoteProjectId;
      if (projectRowId) {
        const { error } = await supabase
          .from('projects')
          .update(payload)
          .eq('id', projectRowId)
          .eq('team_id', activeTeamId);
        if (error) {
          set({ syncing: false });
          return;
        }
      } else {
        const { data, error } = await supabase
          .from('projects')
          .insert(payload)
          .select('id')
          .maybeSingle();
        if (error || !data?.id) {
          set({ syncing: false });
          return;
        }
        projectRowId = (data as { id: string }).id;
        set({ remoteProjectId: projectRowId });
      }

      for (const script of project.scripts) {
        await supabase.from('project_files').upsert(
          {
            project_id: projectRowId,
            filename: script.name,
            content: script.code,
            updated_by: session.user.id,
            updated_at: new Date(script.updatedAt || Date.now()).toISOString(),
          },
          { onConflict: 'project_id,filename' }
        );
      }
      set({ syncing: false, lastPushedAt: Date.now() });
    }, immediate ? 0 : 1200);
  },

  pullProjectFiles: async () => {
    const { remoteProjectId, session } = get();
    if (!supabase || !remoteProjectId) return;
    const { data } = await supabase
      .from('project_files')
      .select('*')
      .eq('project_id', remoteProjectId);
    if (!data) return;

    const store = useProjectStore.getState();
    const project = store.getActiveProject();
    const incoming = data as ProjectFileRow[];

    for (const file of incoming) {
      if (file.updated_by === session?.user.id) continue;
      const local = project.scripts.find((s) => s.name === file.filename);
      if (!local) {
        store.createScript(file.filename, file.content);
      } else if (local.code !== file.content) {
        store.updateScriptCode(local.id, file.content);
      }
    }
  },

  applyRemoteProject: (row) => {
    if (!row?.id) return;
    if (Date.now() < suppressRemoteUntil) return;

    const { remoteProjectId } = get();
    if (!remoteProjectId) set({ remoteProjectId: row.id });

    const store = useProjectStore.getState();
    const project = store.getActiveProject();

    const robotConfig = row.robot_config as
      | {
          robots?: CompetitionProject['robots'];
          activeRobotId?: string;
          attachments?: CompetitionProject['attachments'];
        }
      | undefined;

    suppressRemoteUntil = Date.now() + 1500;
    store.replaceActiveProjectContent({
      name: row.name ?? project.name,
      table: (row.table_config as CompetitionProject['table']) ?? project.table,
      missionModels:
        (row.mission_models as CompetitionProject['missionModels']) ?? project.missionModels,
      ...(robotConfig?.robots ? { robots: robotConfig.robots } : {}),
      ...(robotConfig?.activeRobotId ? { activeRobotId: robotConfig.activeRobotId } : {}),
      ...(robotConfig?.attachments ? { attachments: robotConfig.attachments } : {}),
    });
  },
}));
