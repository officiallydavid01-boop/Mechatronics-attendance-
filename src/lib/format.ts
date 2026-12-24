export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

// Returns an active/ended state plus a short label for a session window.
export function sessionStatus(startAt: string, expiresAt: string, now = Date.now()): {
  state: 'upcoming' | 'active' | 'ended';
  label: string;
} {
  const start = new Date(startAt).getTime();
  const expires = new Date(expiresAt).getTime();
  if (now > expires) return { state: 'ended', label: 'Ended' };
  if (now < start) return { state: 'upcoming', label: 'Starting soon' };
  const minsLeft = Math.max(1, Math.ceil((expires - now) / 60_000));
  return { state: 'active', label: minsLeft >= 2 ? `Active - ends in ${minsLeft} min` : 'Active - ends in under 2 min' };
}
