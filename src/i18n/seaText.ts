import { seaSwedish } from './seaSwedish';
import type { AppLanguage } from '../types/game';
import { ITEM_LIST } from '../data/items';
import { getItemName } from './gameContent';

export function seaText(text: string, lang: AppLanguage) {
  if (lang !== 'sv') return text;
  if (Object.hasOwn(seaSwedish, text)) return seaSwedish[text];
  const need = /^Need (\S+) (.+) on (mainland|Tropica)$/.exec(text);
  if (!need) return text;
  const item = ITEM_LIST.find(it => it.name === need[2]);
  return 'Saknar ' + need[1] + ' ' + (item ? getItemName(item.id, lang) : need[2]) +
    ' på ' + (need[3] === 'mainland' ? 'huvudön' : 'Tropica');
}
