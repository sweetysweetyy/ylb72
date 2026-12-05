import { describe, expect, it } from 'vitest';
import { notificationReadPatch, notificationDestination } from './notification-state';

describe('Notification read rules', () => {
  it('marks only the clicked notification as read', () => {
    expect(notificationReadPatch(['clicked'], false, '2026-11-26T17:26:00Z')).toEqual({ ids: ['clicked'], values: { status: 'read', updated_at: '2026-11-26T17:26:00Z' } });
  });
  it('marks all unread notifications only on explicit request', () => {
    expect(notificationReadPatch([], true, 'now').ids).toBeNull();
  });
  it('keeps navigation inside the app', () => {
    expect(notificationDestination('//external.example')).toBe('/smartteams');
    expect(notificationDestination('/smart-teams')).toBe('/smartteams');
    expect(notificationDestination('/cml')).toBe('/cml');
  });
});