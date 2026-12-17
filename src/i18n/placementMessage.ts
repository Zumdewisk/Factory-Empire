import type { AppLanguage, DepositType } from '../types/game';
import { getDepositName, getTechName } from './gameContent';

// Validation stays in the simulation. These strings are only for presentation.
const swedish: Record<string, string> = {
  'Unknown building type': 'Okänd byggnadstyp',
  'Out of map bounds': 'Utanför kartan',
  'Invalid coordinates': 'Ogiltig plats',
  'Tile occupied by another structure': 'Rutan är redan bebyggd',
  'Water tile occupied by another structure': 'Vattenrutan är redan bebyggd',
  'Unpurchased expansion sector — acquire this land plot first': 'Köp marken först',
  'Generator house must be on dry land (rotate so wheel enters water)':
    'Vrid så att generatorhuset står på land',
  'Mountain terrain too steep for generator house': 'För brant för generatorhuset',
  'Water wheel must sit in river or lake water (rotate to face water)': 'Vrid hjulet mot en flod eller sjö',
  'Water wheel paddle requires open water without a platform': 'Hjulet kräver öppet vatten utan plattform',
  'Pile-Supported Platforms can only be built on water': 'Bygg plattformen på vatten',
  'Pile-Supported Platform already placed here': 'Här finns redan en plattform',
  'Build a Pile-Supported Platform on water first': 'Bygg en plattform på vattnet först',
  'Mountain terrain too steep (requires Tunnel or Mountain extractor)':
    'För brant. Välj en tunnel eller bergsutvinnare',
  'Power cable already placed here': 'Här finns redan en elkabel',
  'Water pipe already placed here': 'Här finns redan ett vattenrör',
  'Conveyor bridge already placed here': 'Här finns redan en bandbro',
  'Bridge can only cross platforms, roads, rails, or perpendicular belts':
    'Korsa en plattform, väg, räls eller ett vinkelrätt band',
  'Underground belt already placed here': 'Här finns redan ett underjordiskt band',
  'Terrain slope too uneven for foundation': 'Marken är för ojämn för grunden',
  'Must be placed directly on a regional mineral deposit': 'Placera på en regional mineralfyndighet',
  'Requires fertile soil or grassland': 'Kräver bördig jord eller gräsmark',
  'Must be built adjacent to a river or lake shoreline': 'Bygg intill en flod eller sjö',
  'Remove structures on top of the platform first': 'Ta bort byggnaderna på plattformen först',
};

export function placementMessage(reason: string, language: AppLanguage) {
  if (language !== 'sv') return reason;
  const deposit = /^Must be placed on (.+) deposit$/.exec(reason);
  if (deposit)
    return (
      'Kräver ' +
      deposit[1]
        .split(' or ')
        .map((id) => getDepositName(id as DepositType, 'sv').toLocaleLowerCase('sv'))
        .join(' eller ')
    );
  const funds = /^Insufficient funds: need (.+), have (.+)$/.exec(reason);
  if (funds) return `Kostar ${funds[1]}. Du har ${funds[2]}`;
  if (reason.startsWith('Requires technology: '))
    return 'Kräver ' + getTechName(reason.slice(21).replaceAll(' ', '_'), 'sv');
  return swedish[reason] ?? reason;
}
