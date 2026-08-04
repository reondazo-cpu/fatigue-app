/**
 * アプリ内の全ルート。下タブに出す/出さないは nav.ts 側の NavRouteName が
 * 決める。ここに新しいルートを足しても、下タブの項目数は変わらない。
 */
export type RouteName = 'home' | 'record' | 'history' | 'week' | 'settings' | 'checkin';
export type Route = { name: RouteName; param?: string };

const NAMES: RouteName[] = ['home', 'record', 'history', 'week', 'settings', 'checkin'];

export function currentRoute(): Route {
  const hash = location.hash.replace(/^#\/?/, '');
  const [name, param] = hash.split('/');
  if (NAMES.includes(name as RouteName)) return { name: name as RouteName, param };
  return { name: 'home' };
}

export function navigate(path: string): void {
  location.hash = `#/${path}`;
}

export function onRouteChange(fn: (r: Route) => void): void {
  window.addEventListener('hashchange', () => fn(currentRoute()));
}
