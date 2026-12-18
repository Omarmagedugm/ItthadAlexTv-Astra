import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveHomeSections } from '../src/lib/homeSections';
import type { HomeSection } from '../src/store';

const legacyLayout: HomeSection[] = [
  { id: 'hero', type: 'hero', active: true, order: 0 },
  { id: 'matches', type: 'matches', active: true, order: 1 },
  { id: 'news', type: 'news', active: true, order: 2 },
];

test('legacy saved layout gains announcement + standings widgets for admin control', () => {
  const sections = resolveHomeSections(legacyLayout, true);
  const announcement = sections.find(s => s.type === 'announcement');
  const standings = sections.find(s => s.type === 'team_standings');
  assert.ok(announcement, 'announcement injected');
  assert.equal(announcement.active, true);
  assert.equal(announcement.link, '/team');
  assert.ok(announcement.order > 0 && announcement.order < 1, 'announcement right after hero');
  assert.ok(standings, 'standings injected');
  assert.ok(standings.order > 1 && standings.order < 2, 'standings right after matches');
});

test('admin-hidden widgets stay hidden and are not duplicated', () => {
  const saved: HomeSection[] = [
    ...legacyLayout,
    { id: 'announcement', type: 'announcement', active: false, order: 5, title: 'مخفي' },
    { id: 'team_standings', type: 'team_standings', active: false, order: 6 },
  ];
  const sections = resolveHomeSections(saved, true);
  assert.equal(sections.filter(s => s.type === 'announcement').length, 1);
  assert.equal(sections.filter(s => s.type === 'team_standings').length, 1);
  assert.equal(sections.find(s => s.type === 'announcement')?.active, false);
  assert.equal(sections.find(s => s.type === 'team_standings')?.active, false);
});

test('defaults include both widgets', () => {
  const sections = resolveHomeSections();
  assert.ok(sections.some(s => s.type === 'announcement'));
  assert.ok(sections.some(s => s.type === 'team_standings'));
});
