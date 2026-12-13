import { BUILDINGS } from '../data/buildings';
import { getDepositName, getItemName } from '../i18n/gameContent';
import { AppLanguage, BuildingInstance, BuildingStatus, GameState } from '../types/game';

export interface BuildingDiagnostic {
  title: string;
  fixText: string;
  severity: 'error' | 'warning';
}

export function hasCanvasWarningBadge(status: BuildingStatus): boolean {
  return (
    status === 'missing_input' ||
    status === 'output_full' ||
    status === 'no_power' ||
    status === 'no_water' ||
    status === 'no_deposit' ||
    status === 'no_workers'
  );
}

export function getBuildingDiagnostic(
  state: GameState,
  b: BuildingInstance,
  lang: AppLanguage = 'en'
): BuildingDiagnostic | null {
  const def = BUILDINGS[b.defId];
  if (!def) return null;
  const sv = lang === 'sv';

  switch (b.status) {
    case 'no_water': {
      if (b.defId === 'water_wheel') {
        return {
          title: sv ? 'Hjulet är inte i vatten' : 'Wheel Not in Water',
          fixText: sv
            ? 'Flytta eller rotera vattenhjulet så att själva hjulet sitter i flod- eller sjövatten och huset på land.'
            : 'Relocate or rotate the Water Wheel Generator so the wheel sits in water while the house sits on land.',
          severity: 'error',
        };
      }
      const noWaterInGrid = state.utilities.waterProducedL <= 0;
      if (noWaterInGrid) {
        return {
          title: sv ? 'Ingen vattenförsörjning' : 'No Water Supply',
          fixText: sv
            ? 'Bygg en vattenpump vid en flod eller sjö (eller ett vattentorn) och dra vattenrör till den här byggnaden.'
            : 'Build a Water Pump next to a river or lake (or a Water Tower), and run Water Pipes near this building.',
          severity: 'error',
        };
      }
      if (def.category === 'residential') {
        return {
          title: sv ? 'Inget vatten till bostäder' : 'No Water to Housing',
          fixText: sv
            ? 'Dra vattenrör från en vattenpump eller ett vattentorn så att de når inom 2 rutor från huset.'
            : 'Extend Water Pipes from a Water Pump or Water Tower so they reach within 2 tiles of this home.',
          severity: 'error',
        };
      }
      return {
        title: sv ? 'Ingen vattenanslutning' : 'No Water Connection',
        fixText: sv
          ? 'Anslut vattenrör från en vattenpump eller ett vattentorn fram till byggnaden.'
          : 'Connect Water Pipes from a Water Pump or Water Tower to reach this building.',
        severity: 'error',
      };
    }

    case 'no_power': {
      if (state.utilities.powerProducedMW <= 0) {
        return {
          title: sv ? 'Ingen elektricitet' : 'No Electricity',
          fixText: sv
            ? 'Bygg ett vattenhjul vid vattnet (eller ett kraftverk) och koppla hit med underjordiska elledningar.'
            : 'Build a Water Wheel Generator by the river (or a Power Plant) and link it here with Underground Power Cables.',
          severity: 'error',
        };
      }
      return {
        title: sv ? 'Frånkopplad från elnätet' : 'Disconnected from Power Grid',
        fixText: sv
          ? 'Dra underjordiska elledningar eller bygg en transformatorstation för att koppla byggnaden till elnätet.'
          : 'Place Underground Power Cables or an Electrical Substation to connect this building to your power network.',
        severity: 'error',
      };
    }

    case 'missing_input': {
      const itemName = b.missingItem ? getItemName(b.missingItem, lang) : null;
      if (def.powerOutputMW && def.powerFuelItem && itemName) {
        return {
          title: sv ? `Saknar ${itemName}` : `Missing ${itemName}`,
          fixText: sv
            ? `Ger bara 25 % eleffekt utan bränsle. Tillför ${itemName} med transportband eller ett närliggande lager för full effekt (${def.powerOutputMW} MW).`
            : `Running at 25% pilot output without fuel. Supply ${itemName} via Conveyor Belts or a nearby Warehouse for full ${def.powerOutputMW} MW power.`,
          severity: 'warning',
        };
      }
      return {
        title: itemName
          ? sv
            ? `Saknar ${itemName}`
            : `Missing ${itemName}`
          : sv
          ? 'Saknar råvaror'
          : 'Missing Input',
        fixText: itemName
          ? sv
            ? `Tillför ${itemName} med transportband eller placera ett lager med ${itemName} i närheten.`
            : `Supply ${itemName} using Conveyor Belts or place a Warehouse stocked with ${itemName} nearby.`
          : sv
          ? 'Koppla transportband med nödvändiga råvaror till byggnaden.'
          : 'Connect Conveyor Belts carrying the required input materials to this building.',
        severity: 'warning',
      };
    }

    case 'output_full':
      return {
        title: sv ? 'Utmatningslager fullt' : 'Output Storage Full',
        fixText: sv
          ? 'Koppla utgående transportband till ett lager eller en fabrik, eller sälj överskottet på marknaden.'
          : 'Connect outgoing Conveyor Belts to a Warehouse or factory, or sell excess goods in the Market.',
        severity: 'warning',
      };

    case 'no_deposit': {
      const depList = b.boundDeposit
        ? getDepositName(b.boundDeposit, lang)
        : def.requiredDeposit?.map((d) => getDepositName(d, lang)).join('/') ||
          (sv ? 'resurs' : 'resource');
      return {
        title: sv ? 'Fyndighet slut' : 'Deposit Exhausted',
        fixText: sv
          ? `Det finns ingen ${depList} kvar under byggnaden. Flytta eller riv den och bygg på en ny fyndighet.`
          : `No ${depList} remains under this extractor. Relocate or demolish it and build on a fresh deposit.`,
        severity: 'error',
      };
    }

    case 'no_workers':
      return {
        title: sv ? 'För få arbetare' : 'Not Enough Workers',
        fixText: sv
          ? 'Bygg fler bostäder (t.ex. stugor) och ge invånarna mat och vatten så att befolkningen växer.'
          : 'Build more residential housing (like Small Cottages) and provide food and water to grow your population.',
        severity: 'warning',
      };

    case 'blocked':
      return {
        title: sv ? 'Transportband blockerat' : 'Belt Blocked',
        fixText: sv
          ? 'Utmatningen framför är full eller frånkopplad. Koppla bandet till ett lager, en fabrik eller en avlastare.'
          : 'The output ahead is full or disconnected. Connect the Conveyor Belt to a Warehouse, factory, or Belt Unloader.',
        severity: 'warning',
      };

    case 'idle': {
      if ((def.category === 'processing' || def.category === 'manufacturing') && !b.recipeId) {
        return {
          title: sv ? 'Inget recept valt' : 'No Recipe Selected',
          fixText: sv
            ? 'Klicka på byggnaden och välj ett produktionsrecept i inspektörspanelen.'
            : 'Click this building and choose a production recipe in the Inspector panel.',
          severity: 'warning',
        };
      }
      return null;
    }

    default:
      return null;
  }
}
