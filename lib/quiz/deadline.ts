// Store an instant. datetime-local fields always show the viewer's wall clock.
export function deadlineInput(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export function deadlineISO(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(value);
  // Reject invalid dates and times skipped by a daylight-saving transition.
  return deadlineInput(value) === value ? date.toISOString() : null;
}

export function displayDeadline(value?: string | null) {
  if (!value || !deadlineInput(value)) return '';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'shortOffset',
  }).format(new Date(value));
}
