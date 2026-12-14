import type { Locale } from './config';
import { ui, type UiKey } from './ui';

export function t(locale: Locale, key: UiKey): string {
  return ui[locale][key];
}

const ZH_PREFIX = '/zh';

export function getLocalizedPath(path: string, locale: Locale): string {
  const isZh = path === ZH_PREFIX || path.startsWith(ZH_PREFIX + '/');
  if (locale === 'zh') {
    if (isZh) return path;
    return path === '/' ? '/zh/' : ZH_PREFIX + path;
  }
  if (!isZh) return path;
  const stripped = path.slice(ZH_PREFIX.length);
  return stripped === '' ? '/' : stripped;
}
