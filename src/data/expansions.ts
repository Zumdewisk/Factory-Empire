import {
  ExpansionDepositType,
  ExpansionRegionId,
  ExpansionState,
  ItemId,
  LandPlotState,
  MapSize,
  MineralRarity,
} from '../types/game';

export const EXPANSION_RING_PAD = 24;
export const EXPANSION_SAVE_VERSION = 2;

export interface ExpansionRegionDef {
  id: ExpansionRegionId;
  order: number;
  name: string;
  nameSv: string;
  subtitle: string;
  subtitleSv: string;
  description: string;
  descriptionSv: string;
  entryPrice: number;
  plotPrices: [number, number, number, number];
  prerequisiteRegion: ExpansionRegionId | null;
  minerals: [ExpansionDepositType, ExpansionDepositType, ExpansionDepositType];
  terrainTopHex: string;
  terrainAccentHex: string;
  borderHex: string;
  side: 'north' | 'east' | 'south' | 'west';
}

export const EXPANSION_REGIONS: ExpansionRegionDef[] = [
  {
    id: 'copper_highlands',
    order: 1,
    name: 'Copper Highlands',
    nameSv: 'Kopparhöglandet',
    subtitle: 'Region I // Terraced Mineral Plateaus',
    subtitleSv: 'Region I // Terrasserade mineralplatåer',
    description:
      'Oxidized highland ridges rich in Copperite, Ferronite, and volcanic Sulfurite seams. Entry corridor for advanced industrial extraction.',
    descriptionSv:
      'Oxiderade höglandsryggar rika på kopparit, ferronit och vulkaniska sulfuritådror. Första steget mot tung råvaruförädling.',
    entryPrice: 250_000,
    plotPrices: [250_000, 420_000, 680_000, 1_050_000],
    prerequisiteRegion: null,
    minerals: ['copperite', 'ferronite', 'sulfurite'],
    terrainTopHex: '#635345',
    terrainAccentHex: '#C47D4E',
    borderHex: '#C49A57',
    side: 'north',
  },
  {
    id: 'azure_caverns',
    order: 2,
    name: 'Azure Caverns',
    nameSv: 'Azurgrottorna',
    subtitle: 'Region II // Crystalline Karst Basin',
    subtitleSv: 'Region II // Kristallint karstbäcken',
    description:
      'Mineralized slate lowlands containing Azurite, Crystallis lattice veins, and deep Cobaltite formations required for electronics and energy storage.',
    descriptionSv:
      'Mineraliserat skifferbäcken med azurit, kristallisådror och djupa koboltitformationer för avancerad elektronik och energilagring.',
    entryPrice: 1_500_000,
    plotPrices: [1_500_000, 2_250_000, 3_400_000, 5_100_000],
    prerequisiteRegion: 'copper_highlands',
    minerals: ['azurite', 'crystallis', 'cobaltite'],
    terrainTopHex: '#3D5566',
    terrainAccentHex: '#5CA4D6',
    borderHex: '#5CA4D6',
    side: 'east',
  },
  {
    id: 'obsidian_basin',
    order: 3,
    name: 'Obsidian Basin',
    nameSv: 'Obsidianbäckenet',
    subtitle: 'Region III // High-Voltage Basalt Caldera',
    subtitleSv: 'Region III // Högspänd basaltkaldera',
    description:
      'Dense volcanic basalt shelf holding energetic Voltarite, structural Obsidianite, and luminescent Aurorite crystal seams.',
    descriptionSv:
      'Tät vulkanisk basaltsluttning med energirik voltarit, strukturell obsidianit och luminescerande auroritådror.',
    entryPrice: 8_000_000,
    plotPrices: [8_000_000, 12_000_000, 18_500_000, 27_000_000],
    prerequisiteRegion: 'azure_caverns',
    minerals: ['voltarite', 'obsidianite', 'aurorite'],
    terrainTopHex: '#333642',
    terrainAccentHex: '#9E7BB5',
    borderHex: '#A678C4',
    side: 'south',
  },
  {
    id: 'nova_frontier',
    order: 4,
    name: 'Nova Frontier',
    nameSv: 'Nova-gränslandet',
    subtitle: 'Region IV // Deep Exotic Anomaly Sector',
    subtitleSv: 'Region IV // Djupt exotiskt anomalibälte',
    description:
      'Outer frontier crust saturated with Novarium, ultra-dense Stellarium, and anomalous Xenocrystal clusters for fusion and robotics.',
    descriptionSv:
      'Yttre gränszon mättad med novarium, ultratätt stellarium och anomala xenokristaller för fusion och autonom robotik.',
    entryPrice: 40_000_000,
    plotPrices: [40_000_000, 62_000_000, 95_000_000, 140_000_000],
    prerequisiteRegion: 'obsidian_basin',
    minerals: ['novarium', 'stellarium', 'xenocrystal'],
    terrainTopHex: '#2C4244',
    terrainAccentHex: '#86B88A',
    borderHex: '#86B88A',
    side: 'west',
  },
];

export const EXPANSION_REGION_MAP: Record<ExpansionRegionId, ExpansionRegionDef> =
  Object.fromEntries(EXPANSION_REGIONS.map((r) => [r.id, r])) as Record<
    ExpansionRegionId,
    ExpansionRegionDef
  >;

export interface ExpansionMineralMeta {
  id: ExpansionDepositType;
  oreItemId: ItemId;
  fragmentsItemId: ItemId;
  concentrateItemId: ItemId;
  refinedItemId: ItemId;
  name: string;
  nameSv: string;
  regionId: ExpansionRegionId;
  rarity: MineralRarity;
  color: string;
  accentColor: string;
  glowColor?: string;
  description: string;
  descriptionSv: string;
}

export const EXPANSION_MINERALS: Record<ExpansionDepositType, ExpansionMineralMeta> = {
  copperite: {
    id: 'copperite',
    oreItemId: 'copperite_ore',
    fragmentsItemId: 'copperite_fragments',
    concentrateItemId: 'copperite_concentrate',
    refinedItemId: 'pure_copperite',
    name: 'Copperite',
    nameSv: 'Kopparit',
    regionId: 'copper_highlands',
    rarity: 'common',
    color: '#B86A3E',
    accentColor: '#E59B62',
    description: 'High-conductivity oxidized mineral alloy mined across Copper Highlands.',
    descriptionSv: 'Högledande oxiderad minerallegering som bryts i Kopparhöglandet.',
  },
  ferronite: {
    id: 'ferronite',
    oreItemId: 'ferronite_ore',
    fragmentsItemId: 'ferronite_fragments',
    concentrateItemId: 'ferronite_concentrate',
    refinedItemId: 'pure_ferronite',
    name: 'Ferronite',
    nameSv: 'Ferronit',
    regionId: 'copper_highlands',
    rarity: 'common',
    color: '#636D7A',
    accentColor: '#9AA7B5',
    description: 'Dense ferromagnetic mineral base for reinforced industrial alloys.',
    descriptionSv: 'Tät ferromagnetisk basmineral för förstärkta industrilegeringar.',
  },
  sulfurite: {
    id: 'sulfurite',
    oreItemId: 'sulfurite_ore',
    fragmentsItemId: 'sulfurite_fragments',
    concentrateItemId: 'sulfurite_concentrate',
    refinedItemId: 'sulfur_compound',
    name: 'Sulfurite',
    nameSv: 'Sulfurit',
    regionId: 'copper_highlands',
    rarity: 'uncommon',
    color: '#B89E38',
    accentColor: '#E8CC58',
    description: 'Reactive yellow-amber mineral processed into chemical reagents and electrolytes.',
    descriptionSv: 'Reaktiv gulbärnstensmineral som förädlas till kemiska reagenser och elektrolyter.',
  },
  azurite: {
    id: 'azurite',
    oreItemId: 'azurite_ore',
    fragmentsItemId: 'azurite_fragments',
    concentrateItemId: 'azurite_concentrate',
    refinedItemId: 'refined_azurite',
    name: 'Azurite',
    nameSv: 'Azurit',
    regionId: 'azure_caverns',
    rarity: 'uncommon',
    color: '#2F6F9E',
    accentColor: '#66B4EB',
    glowColor: '#4BA3E3',
    description: 'Deep cobalt-blue semiconductor crystal used in advanced circuit boards.',
    descriptionSv: 'Djupblå halvledarkristall som används i avancerade kretskort.',
  },
  crystallis: {
    id: 'crystallis',
    oreItemId: 'crystallis_ore',
    fragmentsItemId: 'crystallis_fragments',
    concentrateItemId: 'crystallis_concentrate',
    refinedItemId: 'refined_crystallis',
    name: 'Crystallis',
    nameSv: 'Kristallis',
    regionId: 'azure_caverns',
    rarity: 'uncommon',
    color: '#2F8F8B',
    accentColor: '#6EE0D8',
    glowColor: '#4FD6CC',
    description: 'Turquoise piezo-crystalline lattice ideal for high-capacity energy cells.',
    descriptionSv: 'Turkos piezokristallin struktur perfekt för högkapacitets-energiceller.',
  },
  cobaltite: {
    id: 'cobaltite',
    oreItemId: 'cobaltite_ore',
    fragmentsItemId: 'cobaltite_fragments',
    concentrateItemId: 'cobaltite_concentrate',
    refinedItemId: 'pure_cobaltite',
    name: 'Cobaltite',
    nameSv: 'Koboltit',
    regionId: 'azure_caverns',
    rarity: 'rare',
    color: '#465480',
    accentColor: '#7C8EC9',
    description: 'Heat-resistant metallic crystal essential for alloys and high-grade electrolytes.',
    descriptionSv: 'Värmebeständig metallkristall för legeringar och högvärdiga elektrolyter.',
  },
  voltarite: {
    id: 'voltarite',
    oreItemId: 'voltarite_ore',
    fragmentsItemId: 'voltarite_fragments',
    concentrateItemId: 'voltarite_concentrate',
    refinedItemId: 'refined_voltarite',
    name: 'Voltarite',
    nameSv: 'Voltarit',
    regionId: 'obsidian_basin',
    rarity: 'rare',
    color: '#C77E28',
    accentColor: '#F2B84B',
    glowColor: '#E5A83A',
    description: 'Charge-retaining crystalline ore powering high-output cells and fusion containment.',
    descriptionSv: 'Laddningsbevarande kristallmalm som driver kraftceller och fusionsinneslutning.',
  },
  obsidianite: {
    id: 'obsidianite',
    oreItemId: 'obsidianite_ore',
    fragmentsItemId: 'obsidianite_fragments',
    concentrateItemId: 'obsidianite_concentrate',
    refinedItemId: 'pure_obsidianite',
    name: 'Obsidianite',
    nameSv: 'Obsidianit',
    regionId: 'obsidian_basin',
    rarity: 'rare',
    color: '#343140',
    accentColor: '#6D6785',
    description: 'Vitreous volcanic mineral forged into ultra-rigid structural alloys.',
    descriptionSv: 'Glasaktig vulkanmineral som smids till extremt styva strukturlegeringar.',
  },
  aurorite: {
    id: 'aurorite',
    oreItemId: 'aurorite_ore',
    fragmentsItemId: 'aurorite_fragments',
    concentrateItemId: 'aurorite_concentrate',
    refinedItemId: 'refined_aurorite',
    name: 'Aurorite',
    nameSv: 'Aurorit',
    regionId: 'obsidian_basin',
    rarity: 'very_rare',
    color: '#569E74',
    accentColor: '#98E6B4',
    glowColor: '#7AD49B',
    description: 'Phase-resonant mineral crystal used in quantum circuitry and processor cores.',
    descriptionSv: 'Fasresonant mineralkristall för kvantkretsar och kvantprocessorer.',
  },
  novarium: {
    id: 'novarium',
    oreItemId: 'novarium_ore',
    fragmentsItemId: 'novarium_fragments',
    concentrateItemId: 'novarium_concentrate',
    refinedItemId: 'pure_novarium',
    name: 'Novarium',
    nameSv: 'Novarium',
    regionId: 'nova_frontier',
    rarity: 'very_rare',
    color: '#4B788E',
    accentColor: '#8BC2DB',
    description: 'Super-conductive frontier metal enabling accelerated quantum synthesis.',
    descriptionSv: 'Supraledande gränsmetall som möjliggör accelererad kvantsyntes.',
  },
  stellarium: {
    id: 'stellarium',
    oreItemId: 'stellarium_ore',
    fragmentsItemId: 'stellarium_fragments',
    concentrateItemId: 'stellarium_concentrate',
    refinedItemId: 'pure_stellarium',
    name: 'Stellarium',
    nameSv: 'Stellarium',
    regionId: 'nova_frontier',
    rarity: 'ultra_rare',
    color: '#80879E',
    accentColor: '#CED7F0',
    description: 'Ultra-dense refractory metal required for robotics frames and reactor shielding.',
    descriptionSv: 'Ultratät värmesköldsmetall som krävs för robotramar och reaktorskärmar.',
  },
  xenocrystal: {
    id: 'xenocrystal',
    oreItemId: 'xenocrystal_ore',
    fragmentsItemId: 'xenocrystal_fragments',
    concentrateItemId: 'xenocrystal_concentrate',
    refinedItemId: 'pure_xenocrystal',
    name: 'Xenocrystal',
    nameSv: 'Xenokristall',
    regionId: 'nova_frontier',
    rarity: 'ultra_rare',
    color: '#734499',
    accentColor: '#C48CF2',
    glowColor: '#B16EE8',
    description: 'Anomalous violet crystal lattice channeling stable fusion plasma reactions.',
    descriptionSv: 'Anomal violett kristallstruktur som stabiliserar fusionsplasmareaktioner.',
  },
};

export const EXPANSION_MINERAL_LIST: ExpansionMineralMeta[] = Object.values(EXPANSION_MINERALS);

export function getBaseStarterDimensions(size: MapSize): { width: number; height: number } {
  switch (size) {
    case 'small':
      return { width: 48, height: 48 };
    case 'medium':
      return { width: 72, height: 72 };
    case 'large':
      return { width: 104, height: 104 };
  }
}

export function buildExpansionState(mapSize: MapSize): ExpansionState {
  const base = getBaseStarterDimensions(mapSize);
  const pad = EXPANSION_RING_PAD;
  const starterBounds = { x: pad, y: pad, w: base.width, h: base.height };
  const totalW = base.width + pad * 2;
  const totalH = base.height + pad * 2;

  const plots: Record<string, LandPlotState> = {};

  // Split integer span [start, start + span) cleanly into 4 contiguous segments
  const split4 = (start: number, span: number): [number, number][] => {
    const out: [number, number][] = [];
    let cur = start;
    for (let i = 0; i < 4; i++) {
      const len = Math.floor((span * (i + 1)) / 4) - Math.floor((span * i) / 4);
      out.push([cur, len]);
      cur += len;
    }
    return out;
  };

  // Region 1: Copper Highlands (North strip: x in [0, pad + base.width), y in [0, pad))
  const r1Def = EXPANSION_REGION_MAP.copper_highlands;
  const northSegs = split4(0, pad + base.width);
  const r1Descs = [
    ['Foothill Copperite terraces adjacent to starter sector.', 'Förbergsterrasser med kopparit vid startsektorn.'],
    ['Ferronite ridge plateau with rich iron-analog seams.', 'Ferronitrygg med rika mineralådror.'],
    ['Volcanic Sulfurite vents and mineral shelves.', 'Vulkaniska sulfuritkällor och mineralhyllor.'],
    ['Deep highland massif containing all regional ores.', 'Djupt höglandsmassiv med alla regionens malmer.'],
  ];
  northSegs.forEach(([px, pw], idx) => {
    const id = `copper_highlands_${idx + 1}`;
    plots[id] = {
      id,
      regionId: 'copper_highlands',
      indexInRegion: idx + 1,
      name: `${r1Def.name} Sector ${idx + 1}`,
      nameSv: `${r1Def.nameSv} Sektor ${idx + 1}`,
      description: r1Descs[idx][0],
      descriptionSv: r1Descs[idx][1],
      price: r1Def.plotPrices[idx],
      x: px,
      y: 0,
      w: pw,
      h: pad,
      minerals: [...r1Def.minerals],
      purchased: false,
    };
  });

  // Region 2: Azure Caverns (East strip: x in [pad + base.width, totalW), y in [0, pad + base.height))
  const r2Def = EXPANSION_REGION_MAP.azure_caverns;
  const eastSegs = split4(0, pad + base.height);
  const r2Descs = [
    ['Upper karst entry shelf with Azurite and Crystallis veins.', 'Övre karsthylla med azurit- och kristallisådror.'],
    ['Deep Crystallis cavern basin with mineral pools.', 'Djupt kristallisbäcken med mineraldammar.'],
    ['Cobaltite fault ridge ideal for metallurgy outposts.', 'Koboltitförkastning lämplig för metallurgi.'],
    ['Core Azure Cavern nexus holding dense high-tier clusters.', 'Azurgrottornas kärnzon med täta fyndigheter.'],
  ];
  eastSegs.forEach(([py, ph], idx) => {
    const id = `azure_caverns_${idx + 1}`;
    plots[id] = {
      id,
      regionId: 'azure_caverns',
      indexInRegion: idx + 1,
      name: `${r2Def.name} Sector ${idx + 1}`,
      nameSv: `${r2Def.nameSv} Sektor ${idx + 1}`,
      description: r2Descs[idx][0],
      descriptionSv: r2Descs[idx][1],
      price: r2Def.plotPrices[idx],
      x: pad + base.width,
      y: py,
      w: totalW - (pad + base.width),
      h: ph,
      minerals: [...r2Def.minerals],
      purchased: false,
    };
  });

  // Region 3: Obsidian Basin (South strip: x in [pad, totalW), y in [pad + base.height, totalH))
  const r3Def = EXPANSION_REGION_MAP.obsidian_basin;
  const southSegs = split4(pad, totalW - pad);
  const r3Descs = [
    ['Basalt rim threshold containing Obsidianite and Voltarite.', 'Basaltrand med obsidianit och voltarit.'],
    ['Charged Voltarite fissure plateau.', 'Laddad voltaritspricka på basaltplatån.'],
    ['Luminescent Aurorite shelf above deep caldera.', 'Självlysande aurorithylla ovanför kalderan.'],
    ['Central Obsidian Caldera packed with rare formations.', 'Central obsidiankaldera med rika formationer.'],
  ];
  southSegs.forEach(([px, pw], idx) => {
    const id = `obsidian_basin_${idx + 1}`;
    plots[id] = {
      id,
      regionId: 'obsidian_basin',
      indexInRegion: idx + 1,
      name: `${r3Def.name} Sector ${idx + 1}`,
      nameSv: `${r3Def.nameSv} Sektor ${idx + 1}`,
      description: r3Descs[idx][0],
      descriptionSv: r3Descs[idx][1],
      price: r3Def.plotPrices[idx],
      x: px,
      y: pad + base.height,
      w: pw,
      h: totalH - (pad + base.height),
      minerals: [...r3Def.minerals],
      purchased: false,
    };
  });

  // Region 4: Nova Frontier (West strip: x in [0, pad), y in [pad, totalH))
  const r4Def = EXPANSION_REGION_MAP.nova_frontier;
  const westSegs = split4(pad, totalH - pad);
  const r4Descs = [
    ['Frontier gateway plateau with Novarium and Stellarium veins.', 'Gränsportplatå med novarium- och stellariumådror.'],
    ['Heavy Stellarium crust shelf for superalloy refining.', 'Tung stellariumskorpa för superlegeringar.'],
    ['Anomalous Xenocrystal crater basin.', 'Anomal xenokristallkrater för fusionsproduktion.'],
    ['Omega Anomaly Ridge — richest deposits in the sector.', 'Omega-anomalirygg — sektorns rikaste fyndigheter.'],
  ];
  westSegs.forEach(([py, ph], idx) => {
    const id = `nova_frontier_${idx + 1}`;
    plots[id] = {
      id,
      regionId: 'nova_frontier',
      indexInRegion: idx + 1,
      name: `${r4Def.name} Sector ${idx + 1}`,
      nameSv: `${r4Def.nameSv} Sektor ${idx + 1}`,
      description: r4Descs[idx][0],
      descriptionSv: r4Descs[idx][1],
      price: r4Def.plotPrices[idx],
      x: 0,
      y: py,
      w: pad,
      h: ph,
      minerals: [...r4Def.minerals],
      purchased: false,
    };
  });

  return {
    starterBounds,
    unlockedRegions: ['copper_highlands'],
    plots,
  };
}
