# Factory Empire • Tropica

Utvecklingsgren från `1f5f055`. Era 1–8 behåller sina teknik-ID:n, kostnader och ordningsföljd. Efter fusionstekniken bygger bolaget upp en transoceanisk försörjningskedja. Den sista eran avslutas med en Quantum Core som även används för fartygens högsta uppgraderingsnivå.

![Översiktskarta](tropica/world.webp)

## Starta spelet

Använd Node 22 enligt projektets versionsfil eller Node 24 som i testmiljön. Kör `npm ci` och `npm run dev`. Öppna http://localhost:3000 och logga in som vanligt. Använd en separat testsparfil. Spelets ordinarie molnkoppling är kvar. Inga produktionsdata användes under testerna.

1. Forska i Maritime Engineering efter Apex Fusion Cores & Reactors. Välj Marine Fuel i oljeraffinaderiet. Bygg upp ett lager med minst 100 enheter.
2. Öppna **Sjöfart och Tropica** i byggmenyn. Köp mark vid östkusten i spelets markvy. Välj **East coast** och bygg en Harbor och ett Shipyard på varsin gulmarkerad kustruta. Hamnen behöver 5 rutor längs kusten och 3 inåt land. Varvet behöver 5 längs kusten och 4 inåt land.
3. Välj hemmahamn i **Ports**, beställ ett litet fartyg och forska i Overseas Expansion. Starta expeditionen i **Fleet**. Den kostar $5 000 000, 2 500 RP, 500 stål, 250 stockar och 100 marinbränsle.
4. Efter ankomst ger **Landing** tillgång till en kustsektor med 400 stål, 200 stockar, 60 bränsle och 50 bröd. Bygg en hamn, bostäder och lokal kraft. Köp sedan angränsande sektorer om 12 × 12 rutor. Malm och vulkanområden höjer priset.
5. Koppla två hamnar i **Routes**. Ange mängd och lokal reserv på varje rad i prioriteringsordning. Tilldela fartyget i **Fleet** och välj **Depart** för varje enkelresa tills Heavy Industrial Shipping låser upp automatisk trafik. Miniminivån 0 ger omedelbar avgång, 100 väntar på full last. Väntetid 0 stänger av tidsgränsen.
6. Förädla tropiska varor lokalt eller skeppa dem till huvudön. **Stock** kan överföra importer till en tågstation. Bara huvudön har försäljningstunnlar.

![Landstigningen](tropica/landing.webp)

## Eror och forskning

1. Primitive Industry
2. Early Industry
3. Industrial Revolution
4. Electrical Industry
5. Modern Industry
6. Advanced Technology
7. Future Industry
8. Frontier & Quantum Industry
9. Transoceanic Industry
10. Autonomous Freight Fleets
11. Oceanic Superalloys
12. Volcanic Quantum Energy

| Era | Forskning | RP | Förkunskap |
|---|---|---|---|
| 9 | Maritime Engineering | 5200 | Apex Fusion Cores & Reactors |
| 9 | Overseas Expansion | 3000 | Maritime Engineering |
| 9 | Tropical Forestry | 3200 | Overseas Expansion |
| 10 | Heavy Industrial Shipping | 6800 | Tropical Forestry |
| 10 | Advanced Mining | 5300 | Heavy Industrial Shipping |
| 11 | Advanced Maritime Materials | 8500 | Advanced Mining |
| 11 | Autonomous Container Ports | 7400 | Advanced Maritime Materials |
| 12 | Volcanic Crystal Engineering | 11000 | Autonomous Container Ports |
| 12 | Quantum Propulsion | 12500 | Volcanic Crystal Engineering |

Utöver forskningen behövs följande milstolpar. Beloppen är saldokrav.

* Era 9 kräver en tillverkad avancerad reaktor och $500 000.
* Era 10 kräver levererad last, mahognyplankor och $1 miljon.
* Era 11 kräver ett medelstort fartyg, raffinerad kobolt, volframtackor och $2,5 miljoner.
* Era 12 kräver ett stort fartyg, tillverkat borrhuvud och $5 miljoner.

## Fartyg

![Följ ett fraktfartyg](tropica/ship.webp)

| Klass | Kapacitet | Sekunder per resa | Bränsle | Pris | Byggtid i min | Hamnnivå | Material |
|---|---|---|---|---|---|---|---|
| Small | 500 | 60 | 20 | 500000 | 5 | 1 | 300 Steel Beam, 200 Timber Logs, 50 Hand Tools, 2 Heavy Machinery |
| Medium | 2500 | 90 | 65 | 2500000 | 15 | 2 | 1500 Steel Beam, 500 Reinforced Alloy, 250 Mahogany Planks, 100 Hand Tools, 20 Circuit Boards, 4 Heavy Machinery |
| Large | 10000 | 120 | 180 | 10000000 | 30 | 3 | 5000 Steel Beam, 2000 Reinforced Alloy, 500 Titanium Alloy, 500 Reinforced Timber, 250 Consumer Electronics, 8 Robotics Modules |

Varvet reserverar material och en plats vid beställning. Avbeställning återbetalar oanvänd andel avrundad nedåt. Sandlådans snabbbygge gäller även här. Motor, last, bränsleeffektivitet, lastning och navigering kan uppgraderas tre gånger vardera. Stegen kostar $100 000 och fem maskiner, $200 000 och 15 titanlegeringar samt $300 000 och en kvantkärna.

| Hamnnivå | Hemmaplatser | Kajer | Lastfaktor | Pris till nästa nivå | Stål |
|---|---|---|---|---|---|
| 1 | 2 | 1 | 1 | 250000 | 100 |
| 2 | 4 | 2 | 1.5 | 1000000 | 200 |
| 3 | 6 | 3 | 2 | 2250000 | 300 |
| 4 | 10 | 5 | 3 | 4000000 | 400 |
| 5 | 16 | 8 | 4 | – | – |

## Byggnader

På Tropica använder du samma järnvägsspår (1×1) och tågstation (5×2) som på huvudön. Välj dem under Logistik i byggmenyn. Placera stationen intill en producent och dra spår till en hamn.

Negativ effekt betyder produktion. Arbetskraftskolumnen gäller Tropica. Huvudön använder sitt befintliga elnät.

| Byggnad | Storlek | Plats | Teknik | Pris | Material | MW | Arbetare |
|---|---|---|---|---|---|---|---|
| Harbor | 5×3 | Båda | Maritime Engineering | 180000 | 100 Steel Beam, 50 Timber Logs | 0 | 0 |
| Shipyard | 5×4 | Huvudön | Maritime Engineering | 250000 | 150 Steel Beam, 3 Heavy Machinery | 15 | 0 |
| Cargo Warehouse | 3×2 | Båda | Maritime Engineering | 40000 | 25 Steel Beam | 0 | 0 |
| Harbor Fuel Depot | 2×2 | Båda | Maritime Engineering | 60000 | 30 Steel Beam | 0 | 0 |
| Cargo Crane | 2×2 | Båda | Heavy Industrial Shipping | 100000 | 50 Steel Beam, 2 Heavy Machinery | 0 | 0 |
| Automated Cargo Terminal | 5×4 | Båda | Autonomous Container Ports | 500000 | 25 Titanium Alloy, 10 Consumer Electronics | 0 | 0 |
| Tropical Lumber Mill | 2×2 | Tropica | Tropical Forestry | 25000 | 25 Steel Beam | 3 | 10 |
| Hardwood Sawmill | 3×2 | Tropica | Tropical Forestry | 35000 | 25 Steel Beam | 5 | 15 |
| Charcoal Kiln | 2×2 | Tropica | Tropical Forestry | 20000 | 25 Steel Beam | 2 | 8 |
| Resin Extractor | 2×2 | Tropica | Tropical Forestry | 35000 | 25 Steel Beam | 4 | 12 |
| Mahogany Plantation | 4×4 | Tropica | Tropical Forestry | 75000 | 20 Mahogany Logs | 3 | 18 |
| Advanced Mining Drill | 3×3 | Tropica | Advanced Mining | 110000 | 100 Steel Beam, 2 Heavy Machinery | 20 | 25 |
| Heavy Mining Excavator | 4×3 | Tropica | Advanced Maritime Materials | 275000 | 50 Reinforced Alloy, 4 Robotics Modules, 5 Heavy Machinery | 35 | 45 |
| Deep Core Miner | 4×4 | Tropica | Volcanic Crystal Engineering | 900000 | 50 Titanium Alloy, 5 Industrial Drill Head, 10 Consumer Electronics, 5 Advanced Battery | 70 | 65 |
| Advanced Smelter | 3×3 | Båda | Advanced Mining | 120000 | 100 Steel Beam | 20 | 30 |
| Alloy Foundry | 4×3 | Båda | Advanced Maritime Materials | 200000 | 120 Steel Beam | 25 | 40 |
| Advanced Metal Refinery | 4×3 | Båda | Advanced Mining | 150000 | 100 Steel Beam | 18 | 30 |
| Industrial Tool Factory | 3×3 | Båda | Advanced Maritime Materials | 260000 | 150 Steel Beam | 22 | 40 |
| Composite Material Factory | 3×3 | Båda | Heavy Industrial Shipping | 130000 | 75 Steel Beam | 10 | 20 |
| Battery Factory | 4×3 | Båda | Advanced Maritime Materials | 300000 | 150 Steel Beam | 30 | 50 |
| Crystal Refinery | 4×4 | Båda | Volcanic Crystal Engineering | 600000 | 50 Titanium Alloy | 55 | 75 |
| Advanced Assembly Plant | 5×5 | Båda | Quantum Propulsion | 1200000 | 100 Titanium Alloy | 80 | 100 |
| Workers' House | 2×2 | Tropica | Overseas Expansion | 15000 | 10 Timber Logs | 1 | 0 |
| Residential Apartment | 2×2 | Tropica | Heavy Industrial Shipping | 60000 | 40 Mahogany Planks | 3 | 0 |
| Advanced Residential Building | 3×3 | Tropica | Advanced Maritime Materials | 135000 | 30 Reinforced Timber | 6 | 0 |
| Food Distribution Center | 3×2 | Tropica | Overseas Expansion | 18000 | 25 Steel Beam | 2 | 0 |
| Water Supply Station | 2×2 | Tropica | Overseas Expansion | 18000 | 25 Steel Beam | 2 | 0 |
| Community Center | 3×2 | Tropica | Heavy Industrial Shipping | 50000 | 25 Steel Beam | 4 | 0 |
| Medical Center | 3×2 | Tropica | Advanced Maritime Materials | 90000 | 25 Steel Beam | 5 | 0 |
| Small Diesel Generator | 2×1 | Tropica | Overseas Expansion | 30000 | 25 Steel Beam | -45 | 0 |
| Industrial Fuel Generator | 3×2 | Tropica | Heavy Industrial Shipping | 120000 | 80 Steel Beam, 3 Heavy Machinery | -180 | 0 |
| Advanced Energy Storage Facility | 3×3 | Tropica | Quantum Propulsion | 500000 | 4 Advanced Energy Cell | 0 | 0 |

## Nya resurser

| Resurs | ID | Grundpris |
|---|---|---|
| Marine Fuel | marine_fuel | 120 |
| Mahogany Logs | mahogany | 85 |
| Mahogany Planks | mahogany_planks | 110 |
| Hardwood Charcoal | hardwood_charcoal | 105 |
| Tropical Resin | tropical_resin | 260 |
| Reinforced Timber | reinforced_timber | 720 |
| Cobalt Ore | cobalt_ore | 175 |
| Tungsten Ore | tungsten_ore | 195 |
| Titanium Ore | titanium_ore | 275 |
| Volcanic Crystal | volcanic_crystal | 1850 |
| Refined Cobalt | refined_cobalt | 550 |
| Tungsten Ingot | tungsten_ingot | 890 |
| Titanium Ingot | titanium_ingot | 820 |
| Titanium Alloy | titanium_alloy | 1250 |
| Advanced Composite | advanced_composite | 2450 |
| Industrial Drill Head | drill_head | 7500 |
| Advanced Battery | advanced_battery | 1650 |
| Refined Volcanic Crystal | refined_crystal | 8500 |
| Advanced Energy Cell | advanced_energy_cell | 41000 |
| Quantum Core | quantum_core | 520000 |

## Recept och utvinning

| Byggnad | Insats | Utbyte | Sekunder | Teknik |
|---|---|---|---|---|
| Oil Refinery | 10 Crude Oil | 8 Marine Fuel | 12 | Maritime Engineering |
| Tropical Lumber Mill | Lokal fyndighet | 1 Mahogany Logs | 6 | Tropical Forestry |
| Mahogany Plantation | Odling | 3 Mahogany Logs | 10 | Tropical Forestry |
| Hardwood Sawmill | 2 Mahogany Logs | 4 Mahogany Planks | 8 | Tropical Forestry |
| Charcoal Kiln | 4 Mahogany Logs | 6 Hardwood Charcoal | 10 | Tropical Forestry |
| Resin Extractor | 3 Mahogany Logs | 2 Tropical Resin | 9 | Tropical Forestry |
| Composite Material Factory | 4 Mahogany Planks, 2 Tropical Resin, 1 Steel Beam | 2 Reinforced Timber | 12 | Heavy Industrial Shipping |
| Advanced Mining Drill | Lokal fyndighet | 2 Cobalt Ore | 8 | Advanced Mining |
| Advanced Mining Drill | Lokal fyndighet | 2 Tungsten Ore | 8 | Advanced Mining |
| Advanced Mining Drill | Lokal fyndighet | 2 Titanium Ore | 8 | Advanced Maritime Materials |
| Heavy Mining Excavator | Lokal fyndighet | 6 Cobalt Ore | 8 | Advanced Maritime Materials |
| Heavy Mining Excavator | Lokal fyndighet | 6 Tungsten Ore | 8 | Advanced Maritime Materials |
| Heavy Mining Excavator | Lokal fyndighet | 6 Titanium Ore | 8 | Advanced Maritime Materials |
| Deep Core Miner | Lokal fyndighet | 2 Volcanic Crystal | 18 | Volcanic Crystal Engineering |
| Advanced Metal Refinery | 5 Cobalt Ore, 2 Hardwood Charcoal | 3 Refined Cobalt | 10 | Advanced Mining |
| Advanced Smelter | 5 Tungsten Ore, 3 Hardwood Charcoal | 2 Tungsten Ingot | 10 | Advanced Mining |
| Advanced Metal Refinery | 6 Titanium Ore, 2 Industrial Chemicals | 3 Titanium Ingot | 14 | Advanced Maritime Materials |
| Alloy Foundry | 3 Titanium Ingot, 2 Steel Beam, 1 Refined Cobalt | 3 Titanium Alloy | 15 | Advanced Maritime Materials |
| Composite Material Factory | 3 Tropical Resin, 2 Reinforced Timber, 1 Titanium Alloy | 2 Advanced Composite | 15 | Advanced Maritime Materials |
| Industrial Tool Factory | 3 Tungsten Ingot, 2 Titanium Alloy, 1 Hand Tools | 1 Industrial Drill Head | 20 | Advanced Maritime Materials |
| Battery Factory | 3 Refined Cobalt, 4 Copper Ingot, 2 Tropical Resin, 2 Circuit Boards | 2 Advanced Battery | 18 | Advanced Maritime Materials |
| Crystal Refinery | 5 Volcanic Crystal, 2 Industrial Chemicals, 1 Robotics Modules | 2 Refined Volcanic Crystal | 22 | Volcanic Crystal Engineering |
| Advanced Assembly Plant | 2 Refined Volcanic Crystal, 3 Advanced Battery, 2 Titanium Alloy, 2 Advanced Composite | 1 Advanced Energy Cell | 30 | Quantum Propulsion |
| Advanced Assembly Plant | 5 Refined Volcanic Crystal, 10 Titanium Alloy, 4 Advanced Battery, 8 Consumer Electronics, 5 Tropical Resin, 2 Advanced Energy Cell | 1 Quantum Core | 60 | Quantum Propulsion |

## Lager, transporter och sparfiler

Ekonomivyn räknar ihop befintliga byggnadslager och utleveranser, hamnlagret på huvudön, Tropicas lager och gods under sjötransport eller på lokala godståg på Tropica. Vid lastning dras godset en gång från avsändaren. Det kan användas igen först efter lossning. Marknaden får bara debitera huvudön. Fartygens tankar hör till utrustningen och ingår inte i varulagret. Fartyget behöver bränsle för återresan när det lämnar hemmahamnen. Nödbogsering kostar pengar och tar tre restider.

Tropica använder samma kamera, företagskonto, forskning och klocka som huvudön. En separat fröräknad kustprofil och egna sektorer gör att gamla kartindex, mineralmängder och byggnader ligger kvar. Landytan mäts som antalet rutor som inte är vatten, inklusive köpbar mark. Befintliga lager förblir på huvudön. Sjöfartsdata skapas först vid användning och följer med i lokal sparfil och komprimerad molndata. Sandlådans inställning för att låsa upp allt omfattar nu era 12.

## Verifiering

* Node 24.22.3. TypeScript-kontroll med `npm run lint` och PWA-bygge med `npm run build` gick igenom. Vite varnar för stora JavaScript-paket.
* 38 av 38 tester godkända med `FIRESTORE_EMULATOR_HOST=127.0.0.1:8787 npm test`. Lokal Firestore-emulator 1.19.8 med projektets regler. Utan emulator hoppar testsviten över molntestet.
* Tester täcker bland annat äldre sparfiler, forskningsspärrar, landyta på tre kartstorlekar, lokala kostnader, el, arbetskraft, fartygskö, återbetalning, bogsering, godståg och sparning under transport. Recept testades med förberedda insatsvaror. Progressionstestet tilldelade milstolpar för att prova forskningsordningen.
* Chromium på 1500 × 940 i en lokal testvy med spelets GameViewport och en förberedd expedition. Byggde en hamn, skapade en rutt, tilldelade ett fartyg, begärde avgång och följde resan. Simuleringstiden flyttades fram i testet. Inga konsolfel vid sista körningen. Skärmbilderna kommer från denna vy.
* Korta mätningar över 30 bildrutor gav cirka 60 bilder/s på huvudön före och efter upplåsning, vid landstigningen och i världsvyn. JavaScript-heapen låg på 52–60 MB. Separat simulering av 50 fartyg på en gemensam rutt med en kaj tog 48 ms för 600 steg på en sekund. Det är ett belastningstest där fartyg skapas direkt, inte en uppmätt bildfrekvens för 50 fartyg i trafik.

## Anpassningar och kvarstående begränsningar

* Sjöfarten använder en särskild byggpanel i byggmenyn. Nya anläggningar delar respektive ös lager. De har inte individuella bandanslutningar, och huvudöns sjöfartsanläggningar använder el utan att tilldelas egen personal. Tropicas stationer skickar automatiska godståg till hamnen via anslutna spår. Huvudöns ordinarie tågsystem hanterar försäljning.
* Hamnar ligger på motstående öppna kuster. Fartygen följer en fri farled med fast restid och bränsle per klass och uppgradering. Lastens vikt påverkar inte bränslet. Flera fartyg kan överlappa grafiskt vid en hamn. Hamnutrustning ger bonus på hela ön. Bränsledepån ökar bunkringsmängden per fartyg.
* Krav på förstärkt stål, motorer och komponenter använder befintliga legeringar, maskiner och komponenter. Detta håller ihop produktionskedjorna över eragränsen. Försörjningsbegäran ändrar en befintlig rutt och behåller den ändrade mängden tills spelaren justerar den.
* Vägledningen följer uppnådda mål i sjöfartspanelen. Panelen har delvis engelsk text även i svenskt läge. Flera anläggningar delar modell och flera varor delar symbolform. Vulkanområdet visar kristallfält utan modellerade berg. Den stora kartvyn förenklar terrängen.
* En full kampanj från era 1 till 12, långtidsekonomi, mobil prestanda, tät trafik med många hamnar och verkliga användarkonton har inte verifierats. Molntestet använde enbart emulatorn.

## Ändrade och nya filer

* Ny `docs/TROPICA.md`
* Ny `docs/tropica/landing.webp`
* Ny `docs/tropica/ship.webp`
* Ny `docs/tropica/world.webp`
* Ändrad `src/App.tsx`
* Ändrad `src/audio/soundEngine.ts`
* Ändrad `src/components/BuildDock.tsx`
* Ändrad `src/components/EconomyView.tsx`
* Ändrad `src/components/GameViewport.tsx`
* Ändrad `src/components/MainMenu.tsx`
* Ändrad `src/components/ResearchView.tsx`
* Ny `src/components/SeaPanel.tsx`
* Ändrad `src/data/items.ts`
* Ny `src/data/maritime.ts`
* Ändrad `src/data/recipes.ts`
* Ändrad `src/data/technologies.ts`
* Ändrad `src/engine/cameraMotion.ts`
* Ändrad `src/engine/landExpansion.ts`
* Ny `src/engine/maritime.ts`
* Ny `src/engine/oceanRenderer.ts`
* Ändrad `src/engine/placement.ts`
* Ändrad `src/engine/powerWater.ts`
* Ändrad `src/engine/railway.ts`
* Ändrad `src/engine/simulation.ts`
* Ny `src/engine/tropicalRail.ts`
* Ändrad `src/engine/waterways.ts`
* Ändrad `src/firebase.ts`
* Ändrad `src/i18n/gameContent.ts`
* Ändrad `src/index.css`
* Ändrad `src/types/game.ts`
* Ändrad `tests/cloud.test.ts`
* Ny `tests/maritime.test.ts`
* Ändrad `tests/regressions.test.ts`
* Ändrad `tests/waterways.test.ts`
