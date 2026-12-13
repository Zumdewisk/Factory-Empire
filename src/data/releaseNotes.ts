import { AppLanguage } from '../types/game';

export interface LocalizedReleaseContent {
  title: string;
  summary: string;
  highlights: string[];
}

export interface ReleaseNoteEntry {
  version: string;
  date: string;
  en: LocalizedReleaseContent;
  sv: LocalizedReleaseContent;
}

/**
 * Bump CURRENT_GAME_VERSION and update LATEST_RELEASE whenever shipping a new
 * game update so returning players see the pop-up once in the Start Menu.
 */
export const CURRENT_GAME_VERSION = '1.5.0';

export const LATEST_RELEASE: ReleaseNoteEntry = {
  version: CURRENT_GAME_VERSION,
  date: '2026-12-09',
  en: {
    title: 'Crossings, Minimap, Full Swedish & Cloud Sync',
    summary: 'Key upgrades deployed to Factory Empire:',
    highlights: [
      'Conveyor Bridges & Era 1 Underground Tunnels let belts cross rivers, roads, rails, and perpendicular belts.',
      'Train Stations now support cargo item filters, load/unload/both modes, wait timers, and visible rail route overlays.',
      'Coal & oil industry emit local smog visible in the new Smog overlay; green energy emits zero pollution.',
      'Added Eyedropper (I / Alt+Click), Quick Hotbar (1-9), Drag-Build path previews with live cost/refund, and a collapsible Minimap.',
      'Full Swedish translation across all buildings, items, recipes, technologies, missions, and Logic Center modules.',
      'Automatic full-world Cloud Sync lets you continue saved worlds seamlessly across devices, plus faster cached terrain & upgraded 2.5D animated buildings.',
    ],
  },
  sv: {
    title: 'Uppdatering: Broar, Minimap, Svenska & Molnsynk',
    summary: 'Detta är nytt i den senaste versionen av spelet:',
    highlights: [
      'Transportbandsbroar och underjordiska tunnlar (Era 1) låter band korsa floder, vägar, räls och varandra.',
      'Tågstationer har nu lastfilter per vara, lasta/lossa/båda-val, väntetid och tydliga tågsträckor i kartvyn.',
      'Kolkraftverk och raffinaderier avger lokal miljöpåverkan som syns i det nya Miljö-lagret — grön el ger noll utsläpp.',
      'Nytt Pipett-verktyg (I / Alt+Klick), Snabbfält (1–9), spöklinje med totalkostnad vid dragbygge och infällbar Minimap.',
      'Fullständig svensk översättning av alla byggnader, varor, recept, teknologier, uppdrag och Logikcentrets problem.',
      'Automatisk full molnsynk mellan enheter, snabbare cachad terränggrafik samt uppgraderade 2.5D-byggnader med nya animationer.',
    ],
  },
};

export function getLocalizedRelease(
  release: ReleaseNoteEntry,
  language: AppLanguage
): LocalizedReleaseContent {
  return language === 'sv' ? release.sv : release.en;
}
