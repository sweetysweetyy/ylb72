export function notificationReadPatch(ids: string[], all: boolean, now: string) {
  return { ids: all ? null : ids, values: { status: 'read', updated_at: now } };
}

export function notificationDestination(path: string | null) {
  if (!path || path === '/smart-teams') return '/smartteams';
  if (!path.startsWith('/') || path.startsWith('//') || /[\\\u0000-\u0020]/.test(path)) return '/smartteams';
  return path;
}