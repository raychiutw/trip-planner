import { describe, it, expect } from 'vitest';
import { PRIMARY_NAV_ITEMS, tabDestination } from '../../src/components/shell/navItems';

const tab = (key: string) => PRIMARY_NAV_ITEMS.find((item) => item.key === key)!;

describe('tabDestination（#1831 點 tab 要去哪）', () => {
  it('沒有記住的位置就去 tab 本身', () => {
    expect(tabDestination(tab('map'), null, 'a')).toBe('/map');
    expect(tabDestination(tab('favorites'), null, 'a')).toBe('/favorites');
  });

  it('記住的位置是目前行程就照原樣回去', () => {
    expect(tabDestination(tab('trips'), '/trips?selected=a#day2', 'a')).toBe('/trips?selected=a#day2');
    expect(tabDestination(tab('map'), '/trip/a/map?day=all', 'a')).toBe('/trip/a/map?day=all');
  });

  it('記住的位置是別趟行程就改去目前行程', () => {
    expect(tabDestination(tab('trips'), '/trips?selected=a#day1', 'b')).toBe('/trips?selected=b');
    expect(tabDestination(tab('map'), '/trip/a/map?day=all', 'b c')).toBe('/trip/b%20c/map');
    expect(tabDestination(tab('trips'), '/trip/a/notes', 'b')).toBe('/trips?selected=b');
  });

  it('行程 id 經過編碼也認得是同一趟', () => {
    expect(tabDestination(tab('map'), '/trip/b%20c/map', 'b c')).toBe('/trip/b%20c/map');
    expect(tabDestination(tab('trips'), '/trips?selected=b%20c', 'b c')).toBe('/trips?selected=b%20c');
  });

  it('記住的位置不屬於某趟行程時不改寫', () => {
    expect(tabDestination(tab('trips'), '/trips', 'b')).toBe('/trips');
    expect(tabDestination(tab('map'), '/map', 'b')).toBe('/map');
  });

  it('沒有目前行程時照原樣回去', () => {
    expect(tabDestination(tab('map'), '/trip/a/map', null)).toBe('/trip/a/map');
  });

  it('不依行程的 tab 照原樣回去', () => {
    expect(tabDestination(tab('favorites'), '/favorites/3', 'b')).toBe('/favorites/3');
    expect(tabDestination(tab('bot'), '/bot', 'b')).toBe('/bot');
  });
});
