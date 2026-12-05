export type MailNotice = {
  id: string;
  user_id: string;
  folder: string | null;
  created_at: string | null;
  from_name?: string | null;
  from_address?: string;
  subject?: string;
};

/** Ignore old messages, other accounts, sent mail and duplicate delivery events. */
export function createMailNoticeFilter(userId: string, startedAt: number) {
  const seen = new Set<string>();
  return (mail: Partial<MailNotice>): mail is MailNotice => {
    if (!mail.id || mail.user_id !== userId || mail.folder !== 'inbox' || !mail.created_at
      || !(Date.parse(mail.created_at) >= startedAt) || seen.has(mail.id)) return false;
    seen.add(mail.id);
    if (seen.size > 1000) {
      const oldest = seen.values().next().value;
      if (oldest) seen.delete(oldest);
    }
    return true;
  };
}