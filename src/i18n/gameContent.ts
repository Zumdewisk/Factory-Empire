import { BUILDINGS } from '../data/buildings';
import { EXPANSION_MINERALS } from '../data/expansions';
import { ITEMS, STORE_RETAILER_ALLOWLIST } from '../data/items';
import { RECIPE_MAP } from '../data/recipes';
import { ERA_NAMES, TECH_MAP } from '../data/technologies';
import {
  AppLanguage,
  BiomeType,
  BuildingStatus,
  CampaignMission,
  ChallengeDef,
  DepositType,
  ItemId,
} from '../types/game';

interface LocalizedPair {
  name: string;
  description: string;
}

const BUILDINGS_SV: Record<string, LocalizedPair> = {
  lumberjack_hut: {
    name: 'Skogshuggarstuga',
    description: 'Fäller timmerstockar från närliggande skogsrutor.',
  },
  woodcutter: {
    name: 'Skogsbruksläger',
    description: 'Utbyggt skogsläger med dubbel timmerproduktion.',
  },
  stone_quarry: {
    name: 'Stenbrott',
    description: 'Bryter råsten från stenfyndigheter.',
  },
  iron_mine: {
    name: 'Järngruva',
    description: 'Utvinner järnmalm ur mineralådror.',
  },
  coal_mine: {
    name: 'Kolgruva',
    description: 'Utvinner stenkol för smältverk och ångkraft.',
  },
  copper_mine: {
    name: 'Koppargruva',
    description: 'Utvinner kopparmalm för ledningar och elektronik.',
  },
  sand_extractor: {
    name: 'Sandtag',
    description: 'Muddrar kvartssand från stränder och sandbankar.',
  },
  clay_extractor: {
    name: 'Lertag',
    description: 'Gräver upp fuktig lera vid flodbankar och lerbäddar.',
  },
  water_pump: {
    name: 'Vattenpump',
    description: 'Pumpar färskvatten från intilliggande floder eller sjöar till vattenrör.',
  },
  oil_pump: {
    name: 'Oljeborrtorn',
    description: 'Pumpar råolja ur petroleumfyndigheter.',
  },
  advanced_mineral_extractor: {
    name: 'Djupkärnextraktor',
    description: 'Utvinner sällsynta mineraler för högteknologisk produktion i era 6–7.',
  },
  sawmill: {
    name: 'Sågverk',
    description: 'Sågar timmerstockar till användbara plankor.',
  },
  stone_cutter: {
    name: 'Stenhuggeri',
    description: 'Hugger råsten till byggklara stenblock.',
  },
  furnace: {
    name: 'Masugn',
    description: 'Smälter järn- eller kopparmalm med kol till metalltackor.',
  },
  iron_smelter: {
    name: 'Industriellt smältverk',
    description: 'Högkapacitetsverk med flera härdar för malmtackor.',
  },
  steel_furnace: {
    name: 'Stålverk',
    description: 'Färskar järntackor och kol till höghållfasta stålbalkar.',
  },
  glass_factory: {
    name: 'Glasbruk',
    description: 'Smälter kvartssand och kol till planglas.',
  },
  brickworks: {
    name: 'Tegelbruk',
    description: 'Bränner lera och kol i ugn till murtegel.',
  },
  oil_refinery: {
    name: 'Oljeraffinaderi',
    description: 'Raffinerar råolja till bränsle och polymerplast.',
  },
  chemical_plant: {
    name: 'Kemisk fabrik',
    description: 'Syntetiserar industrikemikalier för elektronik och robotik.',
  },
  textile_mill: {
    name: 'Textilspinneri',
    description: 'Spinner råbomull till vävt tyg.',
  },
  food_processing_facility: {
    name: 'Livsmedelsfabrik',
    description: 'Producerar lagrad ost och konserver för stora städer.',
  },
  tool_workshop: {
    name: 'Verktygssmedja',
    description: 'Smider handverktyg av järntackor och plankor.',
  },
  machinery_factory: {
    name: 'Maskinfabrik',
    description: 'Monterar tunga industrimaskiner av stål och järn.',
  },
  furniture_factory: {
    name: 'Möbelfabrik',
    description: 'Tillverkar möbler av plankor och järn för hushållen.',
  },
  clothing_factory: {
    name: 'Klädfabrik',
    description: 'Syr konsumentkläder av vävt tyg.',
  },
  electronics_factory: {
    name: 'Elektronikfabrik',
    description: 'Tillverkar kretskort och konsumentelektronik.',
  },
  vehicle_factory: {
    name: 'Fordonsfabrik',
    description: 'Tillverkar nyttofordon av stål, maskiner och bränsle.',
  },
  construction_materials_factory: {
    name: 'Byggmaterialfabrik',
    description: 'Tillverkar fönster och prefabricerade byggpaket.',
  },
  advanced_component_factory: {
    name: 'Robotikfabrik',
    description: 'Monterar robotikmoduler, AI-kärnor och fusionskompositer.',
  },
  wheat_farm: {
    name: 'Vete- & Bomullsgård',
    description: 'Odlar vete eller råbomull; ger bäst skörd på bördig jord med vatten.',
  },
  vegetable_farm: {
    name: 'Grönsaks- & Fiberodling',
    description: 'Odlar färska grönsaker eller råbomull till mat och textilier.',
  },
  fruit_orchard: {
    name: 'Fruktträdgård',
    description: 'Odlar frukt som höjer invånarnas näring och variation.',
  },
  livestock_farm: {
    name: 'Boskapsfarm',
    description: 'Föder upp boskap med vete och vatten.',
  },
  dairy_farm: {
    name: 'Mejeri & Mjölkgård',
    description: 'Producerar färsk mjölk av vete och vatten.',
  },
  mill: {
    name: 'Väderkvarn',
    description: 'Maler skördat vete till mjöl.',
  },
  bakery: {
    name: 'Bageri',
    description: 'Bakar mjöl och vatten till färskt bröd.',
  },
  butcher: {
    name: 'Slakteri',
    description: 'Beredning av boskap till styckat kött.',
  },
  greenhouse: {
    name: 'Växthus',
    description: 'Klimatkontrollerad odling med hög avkastning som kräver el och vatten.',
  },
  large_automated_farm: {
    name: 'Automatiserad storgård',
    description: 'Stort mekaniserat jordbrukskomplex med enorm produktion.',
  },
  small_warehouse: {
    name: 'Litet lagerhus',
    description: 'Lagrar upp till 120 varor med ställbara gränser och auto-sälj.',
  },
  large_warehouse: {
    name: 'Stort lagerhus',
    description: 'Lagrar upp till 400 varor och försörjer närliggande produktion.',
  },
  industrial_storage: {
    name: 'Industriellt centrallager',
    description: 'Automatiserat höglager med plats för 900 varor.',
  },
  liquid_storage_tank: {
    name: 'Vätsketank',
    description: 'Trycksatt cistern för olja, bränsle, kemikalier och mjölk.',
  },
  grain_silo: {
    name: 'Spannmålssilo',
    description: 'Vertikal silo för vete, mjöl, bomull och grödor.',
  },
  refrigerated_storage: {
    name: 'Kyllager',
    description: 'Kylt lager för kött, frukt, ost och konserver.',
  },
  distribution_center: {
    name: 'Distributionscentral',
    description: 'Nav som automatiskt levererar lagrade varor till närliggande butiker.',
  },
  road: {
    name: 'Grusstig',
    description: 'Upptrampad grusstig. Personer får +50% gånghastighet och väljer automatiskt den snabbaste rutten.',
  },
  pile_supported_platform: {
    name: 'Pålad plattform',
    description: 'Pålat stål- och betongdäck över vatten som låter dig bygga vägar, band, broar, räls och valfria byggnader ovanpå.',
  },
  conveyor_belt: {
    name: 'Transportband',
    description: 'Transporterar varor snabbt i pilens riktning. Tryck R för att rotera. Håll Vänster Shift för svängt band (Höger → Vänster) eller Höger Shift (Vänster → Höger).',
  },
  conveyor_belt_ltr: {
    name: 'Svängt transportband (Vänster → Höger)',
    description: 'Färdigsvängt 90°-band som tar varor från vänster och för dem åt höger/framåt. Tryck R för att rotera.',
  },
  conveyor_belt_rtl: {
    name: 'Svängt transportband (Höger → Vänster)',
    description: 'Färdigsvängt 90°-band som tar varor från höger och för dem åt vänster/framåt. Tryck R för att rotera.',
  },
  belt_bridge: {
    name: 'Transportbandsbro',
    description: 'Upphöjd bro som korsar vägar, räls, markband och pålade plattformar. Anslut med Broramp.',
  },
  bridge_ramp: {
    name: 'Broramp',
    description: 'Lutande ramp som leder varor upp till eller ner från upphöjda transportbandsbroar.',
  },
  underground_belt: {
    name: 'Underjordiskt transportband',
    description: 'Dras under marken under byggnader, vägar, vatten och ytband. Anslut med Tunnelramp.',
  },
  underground_ramp: {
    name: 'Tunnelramp',
    description: 'Portalramp som leder varor ner i eller upp från underjordiska transportband.',
  },
  splitter: {
    name: 'Bandfördelare',
    description: 'Fördelar varor i 90° åt sidorna eller rakt fram — varannat objekt åker olika håll.',
  },
  filter_belt: {
    name: 'Sorteringsfilter',
    description: 'Styr en vald varutyp till en särskild gren och släpper förbi övriga.',
  },
  railway: {
    name: 'Järnvägsspår',
    description: 'Stålräls för godståg över långa avstånd.',
  },
  bridge_rail: {
    name: 'Järnvägsbro',
    description: 'Förstärkt järnvägsbro för övergångar över vägar och pålade plattformar.',
  },
  train_station: {
    name: 'Tågstation',
    description: 'Godsstation med lager (240 enheter) som skickar automatiska tåg till kopplade Säljtunnlar.',
  },
  sales_tunnel: {
    name: 'Säljtunnel',
    description: 'Underjordisk järnvägstunnel till Säljdepån. Kopplade tåg säljer sin last automatiskt med tunnelbonus.',
  },
  small_house: {
    name: 'Litet timmerhus',
    description: 'Enkel stuga med plats för 4 invånare.',
  },
  medium_house: {
    name: 'Radhus',
    description: 'Tegelradhus med plats för 10 invånare.',
  },
  worker_housing: {
    name: 'Arbetarbarack',
    description: 'Kompakt arbetarbostad för 16 fabriksarbetare.',
  },
  large_house: {
    name: 'Herrgårdsvilla',
    description: 'Rymlig bostad för 24 välbärgade medborgare.',
  },
  apartment_building: {
    name: 'Flerbostadshus',
    description: 'Flervåningshus i staden för 40 invånare.',
  },
  advanced_residential_complex: {
    name: 'Arkologikomplex',
    description: 'Automatiserat höghuskomplex med plats för 80 medborgare.',
  },
  general_store: {
    name: 'Lanthandel',
    description: 'Säljer verktyg och basvaror till invånare och ger butiksintäkter.',
  },
  bakery_shop: {
    name: 'Bageributik',
    description: 'Enda butiken som säljer färskt bröd till omgivande kvarter.',
  },
  grocery_store: {
    name: 'Livsmedelsbutik',
    description: 'Säljer grönsaker, kött, frukt, ost och konserver till medborgarna.',
  },
  furniture_store: {
    name: 'Möbelvaruhus',
    description: 'Säljer hantverksmöbler som höjer trivsel och skatteintäkter.',
  },
  clothing_store: {
    name: 'Klädbutik',
    description: 'Ger lokal butikservice; skräddade kläder säljs på stadstorget.',
  },
  market: {
    name: 'Stadstorg',
    description: 'Livlig marknad som säljer mat, kläder och vardagsvaror.',
  },
  shopping_center: {
    name: 'Galleria',
    description: 'Modernt handelshus som säljer elektronik.',
  },
  coal_power_plant: {
    name: 'Kolkraftverk',
    description: 'Genererar 60 MW el med hjälp av Kol och vatten (25 % effekt utan Kol), men avger lokala utsläpp.',
  },
  wind_turbine: {
    name: 'Vindkraftverk',
    description: 'Utsläppsfritt vindkraftverk som ger 22 MW (mer på kullar).',
  },
  solar_panel: {
    name: 'Solcellspark',
    description: 'Ren solenergianläggning med lågt underhåll som ger 35 MW.',
  },
  water_wheel: {
    name: 'Vattenhjul',
    description: '2×1 flodturbin: placera maskinhuset på land och hjulet i vatten för 15 MW grön el.',
  },
  hydroelectric_plant: {
    name: 'Vattenkraftsdamm',
    description: 'Strandturbin som genererar 90 MW ren vattenkraft.',
  },
  advanced_power_plant: {
    name: 'Gasturbinkraftverk',
    description: 'Bränsledrivet turbinkraftverk som genererar 180 MW med Raffinerat bränsle och vatten (25 % effekt utan bränsle).',
  },
  fusion_reactor: {
    name: 'Fusionsreaktor',
    description: 'Ren plasmareaktor från era 7 som alstrar 600 MW med Fusionskompositer och vatten (25 % effekt utan bränsle).',
  },
  power_line: {
    name: 'Underjordisk elkabel',
    description: 'Nedgrävd kabel som förlänger elnätet 5 rutor. Kan dras under hus och vägar.',
  },
  electrical_substation: {
    name: 'Transformatorstation',
    description: 'Distribuerar högspänning till alla byggnader inom 9 rutor.',
  },
  water_pipe: {
    name: 'Underjordiskt vattenrör',
    description: 'Nedgrävd vattenledning med 3 rutors räckvidd. Kan dras under hus och vägar.',
  },
  water_tower: {
    name: 'Vattentorn',
    description: 'Trycksätter och sprider vatten inom 8 rutors radie.',
  },
  water_treatment: {
    name: 'Vattenreningsverk',
    description: 'Renar 140 L/s vatten, dämpar lokala utsläpp och höjer hälsan.',
  },
  research_center: {
    name: 'Forskningscenter',
    description: 'Alstrar forskningspoäng (FP) för att låsa upp teknologier i 8 eror.',
  },
  hospital: {
    name: 'Stadssjukhus',
    description: 'Förbättrar invånarnas hälsa och motverkar lokal luftförorening.',
  },
  fire_station: {
    name: 'Brandstation',
    description: 'Skyddar närliggande industrizoner och ökar tryggheten i kvarteren.',
  },
  administration_building: {
    name: 'Stadshus',
    description: 'Effektiviserar kommunal skatteindrivning och höjer nöjdheten.',
  },
  maintenance_facility: {
    name: 'Underhållsverkstad',
    description: 'Sänker driftkostnader och höjer fabrikshastigheten med +12% inom radien.',
  },
  advanced_ore_extractor: {
    name: 'Avancerad malmextraktor',
    description: 'Tung automatiserad borrigg för regionala mineralådror. Låser fast vid underliggande åder.',
  },
  industrial_crusher: {
    name: 'Industrikross',
    description: 'Dubbelrotorkross som pulveriserar råmalm till enhetliga mineralfragment.',
  },
  ore_separator: {
    name: 'Malmseparator',
    description: 'Centrifugalseparator som anrikar krossade fragment till koncentrat och industriavfall.',
  },
  advanced_smelter: {
    name: 'Avancerat smältverk',
    description: 'Högtemperaturs-induktionsugn som smälter metallkoncentrat till rena metaller och slagg.',
  },
  chemical_refinery: {
    name: 'Kemiskt raffinaderi',
    description: 'Syntetiserar svavelföreningar, ledande vätskor och avancerade elektrolyter.',
  },
  crystal_processor: {
    name: 'Kristallprocessor',
    description: 'Resonanskammare som förädlar Kristallis-, Azurit-, Voltarit-, Aurorit- och Xenokristallkoncentrat.',
  },
  electronic_fabricator: {
    name: 'Elektronikfabrikator',
    description: 'Fotolitografianläggning som etsar avancerade kretskort och kvantkretskort.',
  },
  alloy_foundry: {
    name: 'Legeringsgjuteri',
    description: 'Trycksatt ljusbågsugn som legerar rena metaller till förstärkta och avancerade legeringar.',
  },
  energy_cell_manufacturer: {
    name: 'Energicellstillverkare',
    description: 'Monterar högkapacitets- och voltaritbaserade energiceller från kristaller och elektrolyter.',
  },
  quantum_assembly_plant: {
    name: 'Kvantmonteringsfabrik',
    description: 'Renrumsfabrik som monterar Kvantprocessorer av flerstegskomponenter.',
  },
  robotics_assembly_plant: {
    name: 'Robotmonteringsfabrik',
    description: 'Automatiserad robotlinje som monterar Industrirobotar av avancerade legeringar och kvantprocessorer.',
  },
  fusion_core_factory: {
    name: 'Fusionskärnfabrik',
    description: 'Högenergianläggning som tillverkar Fusionskärnor av Xenokristall och Voltarit.',
  },
  advanced_reactor_factory: {
    name: 'Avancerad reaktorfabrik',
    description: 'Toppmodern industrianläggning som bygger Avancerade reaktorer av dubbla fusionskärnor.',
  },
};

const ITEMS_SV: Record<ItemId, LocalizedPair> = {
  marine_fuel: {name:'Marinbränsle', description:'Marinbränsle · Sjöfartsindustri'},
  mahogany: {name:'Mahognystockar', description:'Mahognystockar · Sjöfartsindustri'},
  mahogany_planks: {name:'Mahognyplankor', description:'Mahognyplankor · Sjöfartsindustri'},
  hardwood_charcoal: {name:'Träkol', description:'Träkol · Sjöfartsindustri'},
  tropical_resin: {name:'Tropiskt harts', description:'Tropiskt harts · Sjöfartsindustri'},
  reinforced_timber: {name:'Förstärkt trä', description:'Förstärkt trä · Sjöfartsindustri'},
  cobalt_ore: {name:'Koboltmalm', description:'Koboltmalm · Sjöfartsindustri'},
  tungsten_ore: {name:'Volframmalm', description:'Volframmalm · Sjöfartsindustri'},
  titanium_ore: {name:'Titanmalm', description:'Titanmalm · Sjöfartsindustri'},
  volcanic_crystal: {name:'Vulkankristall', description:'Vulkankristall · Sjöfartsindustri'},
  refined_cobalt: {name:'Raffinerad kobolt', description:'Raffinerad kobolt · Sjöfartsindustri'},
  tungsten_ingot: {name:'Volframtacka', description:'Volframtacka · Sjöfartsindustri'},
  titanium_ingot: {name:'Titantacka', description:'Titantacka · Sjöfartsindustri'},
  titanium_alloy: {name:'Titanlegering', description:'Titanlegering · Sjöfartsindustri'},
  advanced_composite: {name:'Avancerad komposit', description:'Avancerad komposit · Sjöfartsindustri'},
  drill_head: {name:'Industriborrhuvud', description:'Industriborrhuvud · Sjöfartsindustri'},
  advanced_battery: {name:'Avancerat batteri', description:'Avancerat batteri · Sjöfartsindustri'},
  refined_crystal: {name:'Förädlad vulkankristall', description:'Förädlad vulkankristall · Sjöfartsindustri'},
  advanced_energy_cell: {name:'Avancerad energicell', description:'Avancerad energicell · Sjöfartsindustri'},
  quantum_core: {name:'Kvantkärna', description:'Kvantkärna · Sjöfartsindustri'},

  logs: { name: 'Timmerstockar', description: 'Fällt timmer redo för sågverk.' },
  stone: { name: 'Råsten', description: 'Bruten sten för stenhuggeri och bygge.' },
  iron_ore: { name: 'Järnmalm', description: 'Orenad järnhaltig malm.' },
  coal: { name: 'Stenkol', description: 'Brännbart kol för masugnar och kraftverk.' },
  copper_ore: { name: 'Kopparmalm', description: 'Mineralmalm som smälts till ledande koppar.' },
  sand: { name: 'Kvartssand', description: 'Fin mineralsand för glastillverkning.' },
  clay: { name: 'Lera', description: 'Fuktig lera som bränns i tegelbruk.' },
  crude_oil: { name: 'Råolja', description: 'Petroleumråvara för bränsle, plast och kemikalier.' },
  rare_minerals: {
    name: 'Sällsynta mineraler',
    description: 'Högvärdiga legeringar och isotoper för robotik och fusion.',
  },
  wheat: { name: 'Vete', description: 'Skördat spannmål som mals till mjöl.' },
  vegetables: { name: 'Grönsaker', description: 'Färska jordbruksvaror till marknader och medborgare.' },
  fruit: { name: 'Frukt', description: 'Trädgårdsfrukt som förbättrar näring och trivsel.' },
  cotton: { name: 'Råbomull', description: 'Naturfibrer som spins till tyg.' },
  livestock: { name: 'Boskap', description: 'Uppfött nötkreatur och får för slakterier.' },
  milk: { name: 'Färsk mjölk', description: 'Mejeriråvara för ost och konserver.' },
  planks: { name: 'Plankor', description: 'Sågat virke för byggnader, lådor och möbler.' },
  cut_stone: { name: 'Huggen sten', description: 'Bearbetade stenblock för grunder och murar.' },
  iron_ingot: { name: 'Järntackor', description: 'Smält järn för verktyg, räls och stål.' },
  steel: { name: 'Stålbalk', description: 'Höghållfast legering för tung industri och järnväg.' },
  copper_ingot: { name: 'Koppartackor', description: 'Renad koppar för elkablar och kretskort.' },
  glass: { name: 'Planglas', description: 'Klara ugnssmälta glasrutor.' },
  bricks: { name: 'Bränt tegel', description: 'Hållfast ugnstegel för fabriker och bostäder.' },
  fuel: { name: 'Raffinerat bränsle', description: 'Destillerat drivmedel för fordon och generatorer.' },
  plastic: { name: 'Polymerplast', description: 'Formad industriplast.' },
  chemicals: { name: 'Industrikemikalier', description: 'Förädlade reagenser för elektronik och legeringar.' },
  fabric: { name: 'Vävt tyg', description: 'Spunnet bomullstyg redo för sömnad.' },
  flour: { name: 'Vetemjöl', description: 'Malet vetemjöl för bagerier.' },
  bread: { name: 'Färskt bröd', description: 'Bakat bröd som endast säljs i Bageributik till stadens invånare.' },
  meat: { name: 'Styckat kött', description: 'Proteinrik mat för arbetare och livsmedelsbutiker.' },
  cheese: { name: 'Lagrad ost', description: 'Hållbar mejerivara med högt näringsvärde.' },
  processed_food: { name: 'Konserver', description: 'Långtidshållbara måltider för tätbefolkade städer.' },
  tools: { name: 'Handverktyg', description: 'Järn- och träverktyg som ökar produktiviteten.' },
  machinery: { name: 'Tunga maskiner', description: 'Mekaniska precisionsenheter för fabriker.' },
  furniture: { name: 'Hantverksmöbler', description: 'Snickerivaror som efterfrågas av hushållen.' },
  clothing: { name: 'Skräddade kläder', description: 'Kläder som säljs på marknader och ökar trivseln.' },
  windows: { name: 'Fönster', description: 'Inramade glasfönster för byggnation.' },
  construction_materials: {
    name: 'Byggsatser',
    description: 'Prefabricerade paket med trä, tegel och fönster.',
  },
  electronic_components: {
    name: 'Kretskort',
    description: 'Kopparetsade kretskort för industriell elektronik.',
  },
  electronics: {
    name: 'Konsumentelektronik',
    description: 'Högvärdiga hushållsapparater och instrument.',
  },
  vehicles: { name: 'Industrifordon', description: 'Motoriserade lastbilar och chassin.' },
  advanced_components: {
    name: 'Robotikmoduler',
    description: 'Precisionsställdon och automatiserade styrenheter.',
  },
  ai_cores: {
    name: 'Autonoma kärnor',
    description: 'Självoptimerande processorer för industriell styrning.',
  },
  quantum_alloys: {
    name: 'Fusionskompositer',
    description: 'Extremt tåliga superlegeringar för era 7-megastrukturer.',
  },
  // 12 Expansion Raw Ores
  copperite_ore: { name: 'Kopparitmalm', description: 'Råmalm med hög ledningsförmåga från Kopparhöglandet.' },
  ferronite_ore: { name: 'Ferronitmalm', description: 'Ferromagnetisk järnanalog malm från Kopparhöglandet.' },
  sulfurite_ore: { name: 'Sulfuritmalm', description: 'Reaktiv gul mineralmalm för kemisk förädling.' },
  azurite_ore: { name: 'Azuritmalm', description: 'Djupblå halvledarkristall från Azurgrottorna.' },
  crystallis_ore: { name: 'Kristallismalm', description: 'Turkos piezokristallin malm från Azurgrottorna.' },
  cobaltite_ore: { name: 'Koboltitmalm', description: 'Värmebeständig metallmalm för legeringar och elektrolyter.' },
  voltarite_ore: { name: 'Voltaritmalm', description: 'Högspänd kristallmalm från Obsidianbäckenet.' },
  obsidianite_ore: { name: 'Obsidianitmalm', description: 'Tät vulkanmineral för strukturlegeringar.' },
  aurorite_ore: { name: 'Auroritmalm', description: 'Fasresonant kristall för kvantkretsar.' },
  novarium_ore: { name: 'Novariummalm', description: 'Supraledande gränsmetall från Nova-gränslandet.' },
  stellarium_ore: { name: 'Stellariummalm', description: 'Ultratät värmesköldsmalm från Nova-gränslandet.' },
  xenocrystal_ore: { name: 'Xenokristallmalm', description: 'Anomal violett kristallmalm för fusionskärnor.' },
  // 12 Crushed Fragments
  copperite_fragments: { name: 'Kopparitfragment', description: 'Krossade kopparitbitar redo för separation.' },
  ferronite_fragments: { name: 'Ferronitfragment', description: 'Krossade ferronitbitar för malmseparatorn.' },
  sulfurite_fragments: { name: 'Sulfuritfragment', description: 'Krossade sulfuritkorn för anrikning.' },
  azurite_fragments: { name: 'Azuritfragment', description: 'Krossade azuritkristaller redo för anrikning.' },
  crystallis_fragments: { name: 'Kristallisfragment', description: 'Krossade turkosa kristallisbitar.' },
  cobaltite_fragments: { name: 'Koboltitfragment', description: 'Granulerad koboltit för separation.' },
  voltarite_fragments: { name: 'Voltaritfragment', description: 'Krossade energifyllda voltaritbitar.' },
  obsidianite_fragments: { name: 'Obsidianitfragment', description: 'Krossad obsidianit redo för separation.' },
  aurorite_fragments: { name: 'Auroritfragment', description: 'Luminescerande auroritfragment.' },
  novarium_fragments: { name: 'Novariumfragment', description: 'Krossade novariumbitar från krossverk.' },
  stellarium_fragments: { name: 'Stellariumfragment', description: 'Täta krossade stellariumfragment.' },
  xenocrystal_fragments: { name: 'Xenokristallfragment', description: 'Laddade violetta xenokristallfragment.' },
  // 12 Concentrates
  copperite_concentrate: { name: 'Kopparitkoncentrat', description: 'Anrikat kopparitpulver för avancerad smältning.' },
  ferronite_concentrate: { name: 'Ferronitkoncentrat', description: 'Anrikat ferronitpulver för smältning.' },
  sulfurite_concentrate: { name: 'Sulfuritkoncentrat', description: 'Anrikad sulfuritråvara för kemiskt raffinaderi.' },
  azurite_concentrate: { name: 'Azuritkoncentrat', description: 'Separerat azuritpulver för kristallprocessorn.' },
  crystallis_concentrate: { name: 'Kristalliskoncentrat', description: 'Anrikat kristallispulver för kristallsyntes.' },
  cobaltite_concentrate: { name: 'Koboltitkoncentrat', description: 'Anrikat koboltitpulver för avancerat smältverk.' },
  voltarite_concentrate: { name: 'Voltaritkoncentrat', description: 'Högspänt voltaritkoncentrat.' },
  obsidianite_concentrate: { name: 'Obsidianitkoncentrat', description: 'Anrikat obsidianitpulver för smältning.' },
  aurorite_concentrate: { name: 'Auroritkoncentrat', description: 'Resonant auroritkoncentrat för förädling.' },
  novarium_concentrate: { name: 'Novariumkoncentrat', description: 'Separerat supraledande novariumpulver.' },
  stellarium_concentrate: { name: 'Stellariumkoncentrat', description: 'Anrikat stellariumpulver för extrem smältning.' },
  xenocrystal_concentrate: { name: 'Xenokristallkoncentrat', description: 'Anrikat xenokristallkoncentrat för kristallsyntes.' },
  // Byproducts
  industrial_waste: { name: 'Industriavfall', description: 'Restprodukter från malmseparation.' },
  industrial_slag: { name: 'Industrislagg', description: 'Smältrester från avancerade smältverk.' },
  // Pure Metals
  pure_copperite: { name: 'Ren kopparit', description: 'Smält ren kopparit för elektronik och kemikalier.' },
  pure_ferronite: { name: 'Ren ferronit', description: 'Smält ren ferronit för förstärkta legeringar.' },
  pure_cobaltite: { name: 'Ren koboltit', description: 'Förädlad koboltit för legeringar och elektrolyter.' },
  pure_obsidianite: { name: 'Ren obsidianit', description: 'Smält obsidianit för värmesköldande legeringar.' },
  pure_novarium: { name: 'Rent novarium', description: 'Supraledande gränsmetall för kvantkretsar.' },
  pure_stellarium: { name: 'Rent stellarium', description: 'Ultratät metall för robotar och reaktorer.' },
  // Chemicals
  sulfur_compound: { name: 'Svavelförening', description: 'Kemisk basprodukt från sulfuritkoncentrat.' },
  conductive_solution: { name: 'Ledande lösning', description: 'Elektrokemisk kopparitvätska för kretskort.' },
  advanced_electrolyte: { name: 'Avancerad elektrolyt', description: 'Högpresterande jonvätska för energiceller.' },
  // Refined Crystals
  refined_azurite: { name: 'Förädlad azurit', description: 'Slipad azuritkristall för kretskort.' },
  refined_crystallis: { name: 'Förädlad kristallis', description: 'Resonant kristallkärna för energiceller.' },
  refined_voltarite: { name: 'Förädlad voltarit', description: 'Stabiliserad högspänd kristall för fusionskärnor.' },
  refined_aurorite: { name: 'Förädlad aurorit', description: 'Fasjusterad auroritprisma för kvantprocessorer.' },
  pure_xenocrystal: { name: 'Ren xenokristall', description: 'Toppren violett fusionskristall från Nova-gränslandet.' },
  // Components
  advanced_circuit_board: { name: 'Avancerat kretskort', description: 'Flerlagers kretskort av kopparit och azurit.' },
  quantum_circuit_board: { name: 'Kvantkretskort', description: 'Faskoherent kvantsubstrat med aurorit.' },
  reinforced_alloy: { name: 'Förstärkt legering', description: 'Koboltitförstärkt ferronitlegering.' },
  advanced_alloy: { name: 'Avancerad legering', description: 'Stellarium-obsidianitlegering för robotik och kvantteknik.' },
  high_capacity_energy_cell: { name: 'Högkapacitets-energicell', description: 'Industriellt batteri av kristallis och elektrolyt.' },
  voltarite_energy_cell: { name: 'Voltarit-energicell', description: 'Extrem kraftcell för fusionsinneslutning.' },
  // Final High-Tech Products
  quantum_processor: { name: 'Kvantprocessor', description: 'Koherent industriell kvantprocessor tillverkad genom flera produktionskedjor.' },
  industrial_robot: { name: 'Industrirobot', description: 'Autonom monteringsrobot driven av Kvantprocessorer.' },
  fusion_core: { name: 'Fusionskärna', description: 'Inneslutningskärna för plasma av Xenokristall och Voltarit.' },
  advanced_reactor: { name: 'Avancerad reaktor', description: 'Slutprodukt och megakraftmodul driven av dubbla fusionskärnor.' },
};

const RECIPES_SV: Record<string, string> = {
  extract_logs_hut: 'Fäll timmer',
  extract_logs_cutter: 'Stor timmeravverkning',
  extract_stone: 'Bryt sten',
  extract_iron: 'Bryt järnmalm',
  extract_coal: 'Bryt kol',
  extract_copper: 'Bryt kopparmalm',
  extract_sand: 'Muddra sand',
  extract_clay: 'Gräv lera',
  extract_oil: 'Pumpa råolja',
  extract_rare: 'Djupkärnutvinning',
  farm_wheat: 'Odla vete',
  farm_cotton_wheat: 'Odla bomull',
  farm_vegetables: 'Odla grönsaker',
  farm_cotton: 'Odla fiberbomull',
  farm_fruit: 'Skörda frukt',
  farm_livestock: 'Föd upp boskap',
  farm_dairy: 'Producera mjölk',
  greenhouse_veg: 'Hydroponiska grönsaker',
  greenhouse_fruit: 'Hydroponisk frukt',
  auto_farm_wheat: 'Automatisk spannmålsskörd',
  auto_farm_cotton: 'Automatisk bomullsskörd',
  mill_flour: 'Mal mjöl',
  bake_bread: 'Baka bröd',
  butcher_meat: 'Stycka kött',
  process_cheese: 'Ysta ost',
  process_rations: 'Konservera mat',
  saw_planks: 'Såga plankor',
  cut_stone_blocks: 'Hugg stenblock',
  furnace_iron: 'Smält järntackor',
  furnace_copper: 'Smält koppartackor',
  smelter_iron_bulk: 'Storskalig järnsmältning',
  smelter_copper_bulk: 'Storskalig kopparsmältning',
  forge_steel: 'Färska stålbalkar',
  kiln_bricks: 'Bränn tegel',
  make_glass: 'Smält planglas',
  marine_fuel: 'Framställ marinbränsle',
  refine_fuel: 'Raffinera bränsle',
  refine_plastic: 'Framställ polymerplast',
  synth_chemicals: 'Syntetisera kemikalier',
  weave_fabric: 'Väv tyg',
  craft_tools: 'Smid handverktyg',
  craft_furniture: 'Snickra möbler',
  tailor_clothing: 'Sy kläder',
  build_machinery: 'Montera maskiner',
  make_windows: 'Montera fönster',
  make_construction_kits: 'Prefabricera byggsatser',
  make_circuit_boards: 'Etsa kretskort',
  make_electronics: 'Montera elektronik',
  assemble_vehicles: 'Tillverka fordon',
  make_robotics: 'Bygg robotikmoduler',
  make_ai_cores: 'Tillverka autonoma kärnor',
  make_quantum_alloys: 'Smid fusionskompositer',
  extract_copperite: 'Bryt kopparitmalm',
  extract_ferronite: 'Bryt ferronitmalm',
  extract_sulfurite: 'Bryt sulfuritmalm',
  extract_azurite: 'Bryt azuritmalm',
  extract_crystallis: 'Bryt kristallismalm',
  extract_cobaltite: 'Bryt koboltitmalm',
  extract_voltarite: 'Bryt voltaritmalm',
  extract_obsidianite: 'Bryt obsidianitmalm',
  extract_aurorite: 'Bryt auroritmalm',
  extract_novarium: 'Bryt novariummalm',
  extract_stellarium: 'Bryt stellariummalm',
  extract_xenocrystal: 'Bryt xenokristallmalm',
  crush_copperite: 'Krossa kopparitmalm',
  crush_ferronite: 'Krossa ferronitmalm',
  crush_sulfurite: 'Krossa sulfuritmalm',
  crush_azurite: 'Krossa azuritmalm',
  crush_crystallis: 'Krossa kristallismalm',
  crush_cobaltite: 'Krossa koboltitmalm',
  crush_voltarite: 'Krossa voltaritmalm',
  crush_obsidianite: 'Krossa obsidianitmalm',
  crush_aurorite: 'Krossa auroritmalm',
  crush_novarium: 'Krossa novariummalm',
  crush_stellarium: 'Krossa stellariummalm',
  crush_xenocrystal: 'Krossa xenokristallmalm',
  separate_copperite: 'Separera kopparit',
  separate_ferronite: 'Separera ferronit',
  separate_sulfurite: 'Separera sulfurit',
  separate_azurite: 'Separera azurit',
  separate_crystallis: 'Separera kristallis',
  separate_cobaltite: 'Separera koboltit',
  separate_voltarite: 'Separera voltarit',
  separate_obsidianite: 'Separera obsidianit',
  separate_aurorite: 'Separera aurorit',
  separate_novarium: 'Separera novarium',
  separate_stellarium: 'Separera stellarium',
  separate_xenocrystal: 'Separera xenokristall',
  smelt_copperite: 'Smält ren kopparit',
  smelt_ferronite: 'Smält ren ferronit',
  smelt_cobaltite: 'Smält ren koboltit',
  smelt_obsidianite: 'Smält ren obsidianit',
  smelt_novarium: 'Smält rent novarium',
  smelt_stellarium: 'Smält rent stellarium',
  refine_sulfur_compound: 'Syntetisera svavelförening',
  refine_conductive_solution: 'Blanda ledande lösning',
  refine_advanced_electrolyte: 'Syntetisera avancerad elektrolyt',
  process_crystallis: 'Förädla kristallis',
  process_azurite: 'Förädla azurit',
  process_voltarite: 'Förädla voltarit',
  process_aurorite: 'Förädla aurorit',
  process_xenocrystal: 'Syntetisera ren xenokristall',
  fab_advanced_circuit: 'Tillverka avancerat kretskort',
  fab_quantum_circuit: 'Tillverka kvantkretskort',
  fab_quantum_circuit_novarium: 'Novarium-dopat kvantkretskort',
  forge_reinforced_alloy: 'Smid förstärkt legering',
  forge_advanced_alloy: 'Smid avancerad legering',
  make_hc_energy_cell: 'Montera högkapacitets-energicell',
  make_voltarite_energy_cell: 'Montera voltarit-energicell',
  assemble_quantum_processor: 'Montera kvantprocessor',
  assemble_fusion_core: 'Konstruera fusionskärna',
  assemble_industrial_robot: 'Montera industrirobot',
  assemble_advanced_reactor: 'Montera avancerad reaktor',
};

const ERA_NAMES_SV: Record<number, string> = {
  9: 'Transoceanisk industri', 10: 'Autonoma fraktflottor', 11: 'Avancerad havsmetallurgi', 12: 'Vulkanisk kvantenergi',
  1: 'Tidig hantverksera',
  2: 'Tidig industri',
  3: 'Industriella revolutionen',
  4: 'Elektrisk industri',
  5: 'Modern industri',
  6: 'Avancerad teknologi',
  7: 'Framtidens industri',
  8: 'Gränslands- & Kvantindustri',
};

const TECHS_SV: Record<string, LocalizedPair> = {
  maritime:{name:'Sjöfartsteknik',description:'Bygg hamnar och varv. Framställ marinbränsle i oljeraffinaderiet.'},
  overseas:{name:'Expansion över havet',description:'Skicka ett fraktfartyg till Tropica och grunda en bosättning.'},
  forestry:{name:'Tropiskt skogsbruk',description:'Förädla mahogny till plankor, harts och träkol.'},
  freight:{name:'Tung sjöfrakt',description:'Automatisera fraktrutter och bygg medelstora fartyg och kranar.'},
  seabed:{name:'Avancerad gruvdrift',description:'Bryt kobolt och volfram på Tropica.'},
  ocean_alloys:{name:'Avancerade marina material',description:'Framställ titanlegeringar, kompositer, batterier och borrhuvuden.'},
  containers:{name:'Autonoma containerhamnar',description:'Bygg stora fraktfartyg och automatiserade terminaler.'},
  volcanic:{name:'Vulkanisk kristallteknik',description:'Bryt och förädla vulkankristaller.'},
  propulsion:{name:'Kvantdrift',description:'Tillverka energiceller och kvantkärnor för flottan.'},
  woodworking: {
    name: 'Skogsbruk & Träarbete',
    description: 'Låser upp Skogsbruksläger för dubbelt så snabb timmeravverkning.',
  },
  stone_processing: {
    name: 'Sten- & Jordbearbetning',
    description: 'Låser upp Stenhuggeri, Sandtag och Lertag.',
  },
  basic_agriculture: {
    name: 'Strukturerat jordbruk',
    description: 'Låser upp Fruktträdgård, Boskapsfarm, Mejeri, Slakteri och Vattentorn.',
  },
  simple_storage: {
    name: 'Spannmålslagring',
    description: 'Låser upp Spannmålssilor för specialiserad jordbrukslagring.',
  },
  iron_processing: {
    name: 'Järn- & Kopparmetallurgi',
    description: 'Låser upp Masugnar och Koppargruvor för metalltackor.',
  },
  basic_tools: {
    name: 'Hantverk & Skråverktyg',
    description: 'Låser upp Verktygssmedja, Möbler, Textilier, Kläder och Butiker.',
  },
  brick_production: {
    name: 'Tegelugnar & Glastillverkning',
    description: 'Låser upp Tegelbruk, Glasbruk, Radhus, Fönster och Brandstation.',
  },
  improved_transportation: {
    name: 'Avancerad bandlogistik',
    description: 'Låser upp Sorteringsfilter, Stora lager och Livsmedelsbutik.',
  },
  basic_machinery: {
    name: 'Maskinteknik',
    description: 'Låser upp Maskinfabrik, Arbetarbarack och Stadshus.',
  },
  steam_power: {
    name: 'Ångkraft & Elnät',
    description: 'Låser upp Kolkraftverk, Elkablar, Industriella smältverk och Underhållsverkstad.',
  },
  steel_production: {
    name: 'Bessemer-ståltillverkning',
    description: 'Låser upp Stålverk för tillverkning av strukturella stålbalkar.',
  },
  railways: {
    name: 'Godsjärnvägar',
    description: 'Låser upp Järnvägsspår, Broar, Stationer, Säljtunnlar och Godståg.',
  },
  advanced_factories: {
    name: 'Urban stadsplanering',
    description: 'Låser upp Herrgårdsvillor, Distributionscentraler och Stadssjukhus.',
  },
  mechanized_agriculture: {
    name: 'Mekaniserat jordbruk',
    description: 'Låser upp Växthus och Automatiserade storgårdar.',
  },
  electricity: {
    name: 'Eldistribution',
    description: 'Låser upp Transformatorstation, Vindkraftverk, Vattenkraftsdamm, Flerbostadshus, Kyllager och Vattenreningsverk.',
  },
  advanced_production: {
    name: 'Industriell livsmedelskonservering',
    description: 'Låser upp Livsmedelsfabriker för ost och konserver (+8% effektivitet).',
  },
  electronics: {
    name: 'Kretsar & Elektronik',
    description: 'Låser upp Elektronikfabriker och Gallerior.',
  },
  oil_processing: {
    name: 'Petroleumraffinering',
    description: 'Låser upp Oljeborrtorn, Oljeraffinaderier, Vätsketankar och Gasturbinkraftverk.',
  },
  advanced_chemistry: {
    name: 'Industriell kemi',
    description: 'Låser upp Kemiska fabriker för industriell kemisyntes.',
  },
  vehicles: {
    name: 'Motoriserade fordon',
    description: 'Låser upp Fordonsfabriker.',
  },
  automated_warehouses: {
    name: 'Automatiserad lagerhållning',
    description: 'Låser upp Industriella centrallager med plats för 900 varor (+10% effektivitet).',
  },
  advanced_construction: {
    name: 'Solenergi & Prefab-arkitektur',
    description: 'Låser upp Solcellsparker och prefabricerade Byggsatser.',
  },
  robotics: {
    name: 'Industriell robotik',
    description: 'Låser upp Robotikfabriker och ger +15% global fabrikshastighet.',
  },
  advanced_materials: {
    name: 'Djupkärnmetallurgi',
    description: 'Låser upp Djupkärnextraktorer för sällsynta mineraler.',
  },
  artificial_intelligence: {
    name: 'Industriella AI-kärnor',
    description: 'Låser upp tillverkning av Autonoma kärnor (+15% effektivitet).',
  },
  autonomous_logistics: {
    name: 'Autonoma arkologier',
    description: 'Låser upp tätbebyggda Arkologikomplex.',
  },
  experimental_materials: {
    name: 'Fusionskompositer',
    description: 'Låser upp superlegeringar som krävs för fusionsinneslutning.',
  },
  fusion_energy: {
    name: 'Kommersiell fusionsenergi',
    description: 'Låser upp 600 MW Fusionsreaktorer för en hel automatiserad industricivilisation.',
  },
  frontier_extraction: {
    name: 'Gränslandsexpansion & Djupborrning',
    description:
      'Låser upp Landexpansion, Mineralregistret och Avancerad malmextraktor för alla 12 regionala malmådror.',
  },
  mineral_beneficiation: {
    name: 'Industriell krossning & separation',
    description:
      'Låser upp Industrikross och Malmseparator för att anrika regional malm till koncentrat.',
  },
  exotic_metallurgy: {
    name: 'Exotisk smältning & kemisk raffinering',
    description:
      'Låser upp Avancerat smältverk och Kemiskt raffinaderi för rena gränsmetaller, svavelföreningar och elektrolyter.',
  },
  crystalline_alloys: {
    name: 'Harmoniska kristaller & ljusbågslegeringar',
    description:
      'Låser upp Kristallprocessor och Legeringsgjuteri för förädlade kristaller och förstärkta superlegeringar.',
  },
  quantum_energetics: {
    name: 'Kvantkretsar & energiceller',
    description:
      'Låser upp Elektronikfabrikator och Energicellstillverkare för kvantkretskort och högkapacitetsceller.',
  },
  quantum_robotics: {
    name: 'Kvantprocessorer & robotik',
    description:
      'Låser upp Kvantmonteringsfabrik och Robotmonteringsfabrik (+15% global fabrikshastighet).',
  },
  apex_fusion_reactors: {
    name: 'Fusionskärnor & avancerade reaktorer',
    description:
      'Låser upp Fusionskärnfabrik och Avancerad reaktorfabrik för megareaktortillverkning (+20% fabrikshastighet).',
  },
};

const MISSIONS_SV: Record<string, { title: string; description: string }> = {
  m1_logs: {
    title: 'Första timmerskörden',
    description: 'Etablera grundläggande skogsbruk och bostäder för att starta bosättningen.',
  },
  m2_sawmill: {
    title: 'Sågning & Lagring',
    description: 'Förädla råtimmer till plankor och lagra din produktion.',
  },
  m3_bakery: {
    title: 'Mätta bosättningen',
    description: 'Bygg vattenförsörjning, veteodling, kvarn och bageri för att föda invånarna.',
  },
  m4_research: {
    title: 'Metallurgins grunder',
    description: 'Bygg ett Forskningscenter och forska fram Järn- & Kopparmetallurgi i era 2.',
  },
  m5_iron: {
    title: 'Automatiserad järnsmältning',
    description: 'Koppla järn- och kolgruvor till en Masugn med transportband.',
  },
  m6_commerce: {
    title: 'Verktyg & Handel',
    description: 'Tillverka handverktyg eller möbler och försörj ett växande stadstorg.',
  },
  m7_power: {
    title: 'Ång- & Stålrevolutionen',
    description: 'Ta steget in i era 3 genom att alstra el och smälta stålbalkar.',
  },
  m8_rail: {
    title: 'Godsjärnvägsnätet',
    description: 'Bind samman avlägsna resursfält med Tågstationer och ett Godståg.',
  },
  m9_electronics: {
    title: 'Elektronikens tidsålder',
    description: 'Gå in i era 4 och montera kretskort och konsumentelektronik.',
  },
  m10_modern: {
    title: 'Petrokemisk högkonjunktur',
    description: 'Utvinn råolja och tillverka motoriserade fordon i era 5.',
  },
  m11_robotics: {
    title: 'Autonom robotik',
    description: 'Ta steget in i era 6 och tillverka Robotikmoduler och Autonoma kärnor.',
  },
  m12_fusion: {
    title: 'Fusionsimperiet',
    description: 'Nå era 7 och starta en Fusionsreaktor för att driva en hel metropol.',
  },
  m13_frontier: {
    title: 'Gränslandsexpansion',
    description:
      'Ta steget in i era 8 genom att låsa upp Landexpansion och utvinna regionala mineraler i Kopparhöglandet.',
  },
  m14_beneficiation: {
    title: 'Malmkrossning & Anrikning',
    description: 'Pulverisera råmalm från gränslandet och anrika den till rena koncentrat.',
  },
  m15_exotic_metallurgy: {
    title: 'Exotisk metallurgi & kemi',
    description: 'Förädla regionala koncentrat till rena metaller och elektrokemiska reagenser.',
  },
  m16_crystalline_alloys: {
    title: 'Kristaller & Superlegeringar',
    description:
      'Expandera in i Azurgrottorna för att förädla resonanskristaller och smida förstärkta legeringar.',
  },
  m17_quantum_energetics: {
    title: 'Kvantkretsar & Energiceller',
    description: 'Etsa flerlagers kretskort och montera industriella energiceller.',
  },
  m18_quantum_robotics: {
    title: 'Kvantprocessorer & Robotik',
    description:
      'Utvinn resurser i Obsidianbäckenet och Nova-gränslandet för att montera Kvantprocessorer och Industrirobotar.',
  },
  m19_apex_reactors: {
    title: 'Avancerad fusionsteknik',
    description: 'Syntetisera Fusionskärnor och tillverka kompletta Avancerade reaktorer.',
  },
  m20_hyper_metropolis: {
    title: 'Planetär industrihegemoni',
    description:
      'Krön ditt gränslandsimperium med en tätbefolkad metropol, gigawattskalig fusionskraft och full automation.',
  },
};

const OBJECTIVES_SV: Record<string, string> = {
  m1_o1: 'Bygg en Skogshuggarstuga vid skog',
  m1_o2: 'Bygg ett Litet timmerhus för arbetare',
  m1_o3: 'Samla 20 Timmerstockar',
  m2_o1: 'Bygg ett Sågverk',
  m2_o2: 'Bygg ett Litet lagerhus',
  m2_o3: 'Producera 30 Plankor',
  m3_o1: 'Bygg en Vattenpump vid en strand',
  m3_o2: 'Bygg en Väderkvarn & Vetegård',
  m3_o3: 'Bygg ett Bageri',
  m3_o4: 'Nå 20 invånare',
  m4_o1: 'Bygg ett Forskningscenter',
  m4_o2: 'Forska fram Järn- & Kopparmetallurgi',
  m5_o1: 'Bygg en Järngruva och Kolgruva',
  m5_o2: 'Bygg en Masugn',
  m5_o3: 'Producera 25 Järntackor',
  m6_o1: 'Bygg en Lanthandel eller Stadstorg',
  m6_o2: 'Producera 20 Handverktyg',
  m6_o3: 'Nå 40 invånare',
  m7_o1: 'Bygg ett Kolkraftverk',
  m7_o2: 'Generera 60 MW el',
  m7_o3: 'Producera 25 Stålbalkar',
  m8_o1: 'Bygg 2 Tågstationer',
  m8_o2: 'Sätt in minst 1 Godståg',
  m9_o1: 'Bygg en Elektronikfabrik',
  m9_o2: 'Producera 15 Konsumentelektronik',
  m9_o3: 'Nå 80 invånare',
  m10_o1: 'Bygg ett Oljeraffinaderi',
  m10_o2: 'Producera 10 Industrifordon',
  m11_o1: 'Bygg en Robotikfabrik',
  m11_o2: 'Producera 10 Autonoma kärnor',
  m12_o1: 'Bygg en Fusionsreaktor',
  m12_o2: 'Nå 150 invånare',
  m13_o1: 'Forska fram Gränslandsexpansion & Djupborrning',
  m13_o2: 'Bygg en Avancerad malmextraktor i ett expansionsområde',
  m13_o3: 'Utvinn 50 Kopparitmalm',
  m14_o1: 'Forska fram Industriell krossning & separation',
  m14_o2: 'Bygg en Industrikross',
  m14_o3: 'Bygg en Malmseparator',
  m14_o4: 'Producera 35 Kopparitkoncentrat',
  m15_o1: 'Forska fram Exotisk smältning & kemisk raffinering',
  m15_o2: 'Bygg ett Avancerat smältverk',
  m15_o3: 'Bygg ett Kemiskt raffinaderi',
  m15_o4: 'Producera 20 Ledande lösning',
  m16_o1: 'Forska fram Harmoniska kristaller & ljusbågslegeringar',
  m16_o2: 'Bygg en Kristallprocessor',
  m16_o3: 'Bygg ett Legeringsgjuteri',
  m16_o4: 'Producera 20 Förstärkt legering',
  m17_o1: 'Forska fram Kvantkretsar & energiceller',
  m17_o2: 'Bygg en Elektronikfabrikator',
  m17_o3: 'Bygg en Energicellstillverkare',
  m17_o4: 'Producera 15 Högkapacitets-energicell',
  m18_o1: 'Forska fram Kvantprocessorer & robotik',
  m18_o2: 'Bygg en Kvantmonteringsfabrik',
  m18_o3: 'Bygg en Robotmonteringsfabrik',
  m18_o4: 'Producera 5 Industrirobotar',
  m19_o1: 'Forska fram Fusionskärnor & avancerade reaktorer',
  m19_o2: 'Bygg en Fusionskärnfabrik',
  m19_o3: 'Bygg en Avancerad reaktorfabrik',
  m19_o4: 'Producera 2 Avancerade reaktorer',
  m20_o1: 'Nå 300 invånare',
  m20_o2: 'Generera 1 800 MW el',
  m20_o3: 'Producera 5 Avancerade reaktorer',
  m20_o4: 'Producera 10 Industrirobotar',
  c1_o1: 'Producera 100 Stålbalkar',
  c2_o1: 'Nå 100 invånare',
  c2_o2: 'Producera 80 Färskt bröd',
  c3_o1: 'Anslut 2 godståg till försäljningstunnlar',
  c3_o2: 'Ha $25 000 i kassan',
  c4_o1: 'Ha $15 000 i kassan',
  c4_o2: 'Producera 40 Tunga maskiner',
};

const CHALLENGES_SV: Record<string, { title: string; description: string; difficulty: string }> = {
  chal_steel_rush: {
    title: 'Stålrusch',
    description: 'Producera 100 Stålbalkar före 12-minutersgränsen med era 3-teknik.',
    difficulty: 'Normal',
  },
  chal_breadbasket: {
    title: 'Spannmålsmetropol',
    description: 'Bygg upp och mätta en blomstrande stad med 100 invånare inom 15 minuter.',
    difficulty: 'Normal',
  },
  chal_freight_baron: {
    title: 'Järnvägsbaron',
    description: 'Driv ett godstågsnät med 2 tåg över en stor karta och tjäna $25 000.',
    difficulty: 'Svår',
  },
  chal_compact_profit: {
    title: 'Kompakt industrialist',
    description: 'Samla $15 000 på en resursknapp liten karta utan tidsgräns.',
    difficulty: 'Mästare',
  },
};

const BIOMES_SV: Record<BiomeType, string> = {
  grassland: 'Gräsmark',
  forest: 'Skog',
  fertile: 'Bördig jord',
  water: 'Vatten',
  rock: 'Klippmark',
  hill: 'Kulle',
  mountain: 'Berg',
  sand: 'Sandstrand',
};

const DEPOSITS_SV: Record<DepositType, string> = {
  wood: 'Skog/Timmer',
  stone: 'Sten',
  iron: 'Järnmalm',
  coal: 'Stenkol',
  copper: 'Kopparmalm',
  sand: 'Sand',
  clay: 'Lera',
  oil: 'Råolja',
  rare: 'Sällsynta mineraler',
  copperite: 'Kopparit',
  ferronite: 'Ferronit',
  sulfurite: 'Sulfurit',
  azurite: 'Azurit',
  crystallis: 'Kristallis',
  cobaltite: 'Koboltit',
  voltarite: 'Voltarit',
  obsidianite: 'Obsidianit',
  aurorite: 'Aurorit',
  novarium: 'Novarium',
  stellarium: 'Stellarium',
  xenocrystal: 'Xenokristall',
};

export function getBuildingName(defId: string, lang: AppLanguage): string {
  if (lang === 'sv' && BUILDINGS_SV[defId]) return BUILDINGS_SV[defId].name;
  return BUILDINGS[defId]?.name || defId;
}

export function getStoreRetailerNames(itemId: ItemId, lang: AppLanguage): string | null {
  const retailers = STORE_RETAILER_ALLOWLIST[itemId];
  if (!retailers?.length) return null;
  return retailers
    .map((retailerId) => getBuildingName(retailerId, lang))
    .join(lang === 'sv' ? ' eller ' : ' or ');
}

export function getBuildingDesc(defId: string, lang: AppLanguage): string {
  if (lang === 'sv' && BUILDINGS_SV[defId]) return BUILDINGS_SV[defId].description;
  return BUILDINGS[defId]?.description || '';
}

export function getItemName(itemId: ItemId | string, lang: AppLanguage): string {
  if (lang === 'sv' && ITEMS_SV[itemId as ItemId]) return ITEMS_SV[itemId as ItemId].name;
  return ITEMS[itemId as ItemId]?.name || itemId;
}

export function getItemDesc(itemId: ItemId, lang: AppLanguage): string {
  if (lang === 'sv' && ITEMS_SV[itemId]) return ITEMS_SV[itemId].description;
  return ITEMS[itemId]?.description || '';
}

export function getRecipeName(recipeId: string, lang: AppLanguage): string {
  if (lang === 'sv' && RECIPES_SV[recipeId]) return RECIPES_SV[recipeId];
  return RECIPE_MAP[recipeId]?.name || recipeId;
}

export function getEraName(era: number, lang: AppLanguage): string {
  if (lang === 'sv' && ERA_NAMES_SV[era]) return ERA_NAMES_SV[era];
  return ERA_NAMES[era] || `Era ${era}`;
}

export function getTechName(techId: string, lang: AppLanguage): string {
  if (lang === 'sv' && TECHS_SV[techId]) return TECHS_SV[techId].name;
  return TECH_MAP[techId]?.name || techId;
}

export function getTechDesc(techId: string, lang: AppLanguage): string {
  if (lang === 'sv' && TECHS_SV[techId]) return TECHS_SV[techId].description;
  return TECH_MAP[techId]?.description || '';
}

export function getMissionTitle(m: CampaignMission, lang: AppLanguage): string {
  if (lang === 'sv' && MISSIONS_SV[m.id]) return MISSIONS_SV[m.id].title;
  return m.title;
}

export function getMissionDesc(m: CampaignMission, lang: AppLanguage): string {
  if (lang === 'sv' && MISSIONS_SV[m.id]) return MISSIONS_SV[m.id].description;
  return m.description;
}

export function getObjectiveDesc(objId: string, fallback: string, lang: AppLanguage): string {
  if (lang === 'sv' && OBJECTIVES_SV[objId]) return OBJECTIVES_SV[objId];
  return fallback;
}

export function getChallengeMeta(ch: ChallengeDef, lang: AppLanguage): {
  title: string;
  description: string;
  difficulty: string;
} {
  if (lang === 'sv' && CHALLENGES_SV[ch.id]) return CHALLENGES_SV[ch.id];
  return { title: ch.title, description: ch.description, difficulty: ch.difficulty };
}

export function getBiomeName(biome: BiomeType, lang: AppLanguage): string {
  if (lang === 'sv' && BIOMES_SV[biome]) return BIOMES_SV[biome];
  return biome;
}

export function getDepositName(dep: DepositType, lang: AppLanguage): string {
  if (lang === 'sv' && DEPOSITS_SV[dep]) return DEPOSITS_SV[dep];
  if (dep in EXPANSION_MINERALS) {
    return EXPANSION_MINERALS[dep as keyof typeof EXPANSION_MINERALS].name;
  }
  return dep;
}

export function getLocalizedUpgradeBenefit(
  level: number,
  lang: AppLanguage,
  isExpansionMachine = false
): string {
  if (isExpansionMachine) {
    if (lang === 'sv') {
      if (level === 1) return 'Nivå 2: 1.25× hastighet · +15% effektbehov';
      if (level === 2) return 'Nivå 3: 1.50× hastighet · +30% effektbehov';
      if (level === 3) return 'Nivå 4: 2.00× hastighet · +55% effektbehov';
      if (level === 4) return 'Nivå 5: 2.50× hastighet · +85% effektbehov (max)';
      return 'Maximal uppgraderingsnivå uppnådd';
    }
    if (level === 1) return 'Lv.2: 1.25× speed · +15% power load';
    if (level === 2) return 'Lv.3: 1.50× speed · +30% power load';
    if (level === 3) return 'Lv.4: 2.00× speed · +55% power load';
    if (level === 4) return 'Lv.5: 2.50× speed · +85% power load (max tier)';
    return 'Maximum Upgrade Reached';
  }
  if (lang === 'sv') {
    if (level === 1) return 'Nivå 2: +20% produktionshastighet';
    if (level === 2) return 'Nivå 3: +45% produktionshastighet';
    if (level === 3) return 'Nivå 4: +70% produktionshastighet · +60% lagerkapacitet';
    if (level === 4) return 'Nivå 5: +100% hastighet · -25% underhåll';
    return 'Maximal uppgraderingsnivå uppnådd';
  }
  if (level === 1) return 'Lv.2: +20% production speed';
  if (level === 2) return 'Lv.3: +45% production speed';
  if (level === 3) return 'Lv.4: +70% speed · +60% storage capacity';
  if (level === 4) return 'Lv.5: +100% speed · -25% upkeep';
  return 'Maximum Upgrade Reached';
}

export function getLocalizedStatusLabel(status: BuildingStatus, lang: AppLanguage): string {
  const en: Record<BuildingStatus, string> = {
    constructing: 'Constructing',
    running: 'Running',
    idle: 'Idle',
    missing_input: 'Missing Input',
    output_full: 'Output Full',
    no_power: 'No Electricity',
    no_water: 'No Water',
    no_workers: 'Understaffed',
    no_deposit: 'Deposit Exhausted',
    blocked: 'Belt Blocked',
  };
  const sv: Record<BuildingStatus, string> = {
    constructing: 'Under konstruktion',
    running: 'I drift',
    idle: 'Vilande',
    missing_input: 'Saknar råvara',
    output_full: 'Utmatning full',
    no_power: 'Ingen elektricitet',
    no_water: 'Inget vatten',
    no_workers: 'Underbemannad',
    no_deposit: 'Fyndighet slut',
    blocked: 'Band blockerat',
  };
  return (lang === 'sv' ? sv : en)[status] || status;
}
