import { describe, expect, it } from 'vitest';
import { createMailNoticeFilter } from './mail-notice';

const start = Date.parse('2026-11-26T22:04:00Z');
const mail = { id: 'new-mail', user_id: 'user-1', folder: 'inbox', created_at: '2026-11-26T22:04:01Z' };

describe('global incoming mail alerts', () => {
  it('accepts a new incoming email for the connected user', () => {
    expect(createMailNoticeFilter('user-1', start)(mail)).toBe(true);
  });
  it('never alerts for another user’s email', () => {
    expect(createMailNoticeFilter('user-2', start)(mail)).toBe(false);
  });
  it('ignores sent mail and drafts', () => {
    const accept = createMailNoticeFilter('user-1', start);
    expect(accept({ ...mail, folder: 'sent' })).toBe(false);
    expect(accept({ ...mail, folder: 'drafts' })).toBe(false);
  });
  it('does not replay old mail on opening the application', () => {
    expect(createMailNoticeFilter('user-1', start)({ ...mail, created_at: '2026-11-26T22:03:59Z' })).toBe(false);
  });
  it('alerts only once when Realtime and polling deliver the same email', () => {
    const accept = createMailNoticeFilter('user-1', start);
    expect(accept(mail)).toBe(true);
    expect(accept(mail)).toBe(false);
  });
});