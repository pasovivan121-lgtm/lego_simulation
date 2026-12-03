import { useTeamStore } from '../auth/useTeamStore';
import { uploadTeamAsset } from './supabase';

/**
 * Mirror an uploaded mat / .glb / .io model into the team's private bucket at
 * `{team_id}/{project_id}/{filename}` so teammates can fetch it.
 *
 * The simulator keeps rendering from the local data URL (instant, offline-safe);
 * the bucket copy is the shared source of truth for the team. Storage RLS makes
 * the upload fail silently for anyone outside the team, so this never blocks an
 * import in local-only mode.
 */
export function archiveUploadedFile(file: File | Blob, filename: string, projectId: string): void {
  const { activeTeamId, session } = useTeamStore.getState();
  if (!activeTeamId || !session) return;
  void uploadTeamAsset(activeTeamId, projectId, file, filename).catch(() => undefined);
}
