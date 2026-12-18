import { BUILDING_LIST } from '../src/data/buildings';
import { RECIPES } from '../src/data/recipes';
import { LATEST_RELEASE } from '../src/data/releaseNotes';
import { getBuildingDesc, getBuildingName, getItemName, getTechName } from '../src/i18n/gameContent';
import type { AppLanguage } from '../src/types/game';

const origin = 'https://factory-empire.cloud.run';
const sections = {
  home: ['Factory Empire', 'Factory Empire'],
  play: ['Game modes', 'Spellägen'],
  guide: ['First steps', 'Kom igång'],
  buildings: ['Buildings', 'Byggnader'],
  production: ['Production', 'Produktion'],
  automation: ['Automation', 'Automatisering'],
  updates: ['Updates', 'Nyheter'],
};
type Section = keyof typeof sections;
const pages = Object.keys(sections) as Section[];
const languages: AppLanguage[] = ['en', 'sv'];
const path = (lang: AppLanguage, page: Section) =>
  (lang === 'sv' ? '/sv/' : '/') + (page === 'home' ? '' : page + '/');
const escape = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

export function handbook(lang: AppLanguage, page: Section) {
  const sv = lang === 'sv';
  const t = (en: string, se: string) => (sv ? se : en);
  const other = sv ? 'en' : 'sv';
  const url = origin + path(lang, page);
  const home = path(lang, 'home');
  const label = (key: Section) => sections[key][sv ? 1 : 0];
  const link = (key: Section, text = label(key)) =>
    `<a href="${path(lang, key)}"${page === key ? ' aria-current="page"' : ''}>${text}</a>`;
  const image = (name: string, caption: string, width = 1280, height = 720) =>
    `<figure><img src="/handbook/${name}" width="${width}" height="${height}" loading="lazy" alt="${caption}"><figcaption>${caption}</figcaption></figure>`;
  const building = (id: string) => escape(getBuildingName(id, lang));
  const requirements = (tech?: string) => (tech ? ' · ' + escape(getTechName(tech, lang)) : '');
  const titles = {
    home: t(
      'Factory Empire – Free Online Factory & Automation Game',
      'Factory Empire – Gratis fabriksspel i webbläsaren',
    ),
    play: t('Play Factory Empire online – Choose a game mode', 'Spela Factory Empire – Välj spelläge'),
    guide: t(
      'Factory Empire beginner’s guide – From logs to planks',
      'Nybörjarguide till Factory Empire – Från stock till planka',
    ),
    buildings: t(
      'Factory Empire buildings – Costs, workers and eras',
      'Byggnader i Factory Empire – Priser, personal och epoker',
    ),
    production: t(
      'Factory Empire production chains and recipes',
      'Produktionskedjor och recept i Factory Empire',
    ),
    automation: t(
      'Factory Empire automation – Conveyors, power and water',
      'Automatisering i Factory Empire – Transportband, el och vatten',
    ),
    updates: t('Factory Empire updates and release notes', 'Factory Empire – Nyheter och uppdateringar'),
  };
  const descriptions = {
    home: t(
      'Play Factory Empire for free in your browser. Build a town, move raw materials on conveyors and automate production from timber to finished goods.',
      'Spela Factory Empire gratis i webbläsaren. Bygg en stad, frakta råvaror på transportband och automatisera produktionen från timmer till färdiga varor.',
    ),
    play: t(
      'Choose a guided campaign, build freely in Sandbox or race the clock in a challenge. Learn how to save a world and continue on another device.',
      'Välj kampanj, bygg fritt i sandlådan eller tävla mot klockan. Så sparar du världen och fortsätter på en annan enhet.',
    ),
    guide: t(
      'Complete the first two campaign missions. Find trees, house your workers, collect 20 logs and produce your first 30 planks.',
      'Klara kampanjens två första uppdrag. Hitta skog, bygg bostäder, samla 20 stockar och producera dina första 30 plankor.',
    ),
    buildings: t(
      `Compare ${BUILDING_LIST.length} buildings and transport options by cost, staffing and unlock requirements before you expand your factory.`,
      `Jämför ${BUILDING_LIST.length} byggnader och transportlösningar. Se kostnad, personalbehov och krav för att låsa upp dem innan du bygger ut.`,
    ),
    production: t(
      `Plan a production line with all ${RECIPES.length} recipes. Check the inputs, output and base cycle time for each machine.`,
      `Planera en produktionslinje med spelets ${RECIPES.length} recept. Se vilka råvaror som krävs, vad du får ut och hur lång tid varje cykel tar.`,
    ),
    automation: t(
      'Trace a stalled conveyor, route a belt under a road and check whether your machines are connected to the power and water networks.',
      'Felsök ett stillastående transportband, dra det under en väg och kontrollera att maskinerna är anslutna till el- och vattennäten.',
    ),
    updates: t(
      'See what changed in Factory Empire, including automatic network views, cross-device saves and the adjustable toolbar.',
      'Se vad som ändrats i Factory Empire, från automatiska nätvyer till sparning mellan enheter och ett anpassningsbart toppfält.',
    ),
  };
  const title = titles[page];
  const description = descriptions[page];
  const screenshot = origin + '/handbook/factory.jpg';
  const shareImage = origin + '/thumbnail.png';
  const shareTitle = page === 'home' ? 'Factory Empire' : title;
  const shareDescription = page === 'home'
    ? t('Build factories, automate production and grow your industrial empire.',
        'Bygg fabriker, automatisera produktionen och utöka ditt industriimperium.')
    : description;
  const gameId = origin + '/#game';
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': origin + '/#site',
        name: 'Factory Empire',
        url: origin + '/',
        inLanguage: languages,
      },
      {
        '@type': 'WebPage',
        '@id': url + '#page',
        url,
        name: title,
        description,
        inLanguage: lang,
        isPartOf: { '@id': origin + '/#site' },
        about: { '@id': gameId },
      },
      {
        '@type': 'VideoGame',
        '@id': gameId,
        name: 'Factory Empire',
        url: origin + '/',
        image: shareImage,
        screenshot,
        gamePlatform: 'Web browser',
        inLanguage: languages,
        genre: ['Simulation', 'Strategy'],
        isAccessibleForFree: true,
      },
    ],
  };
  const head = `<title>${escape(title)}</title>
    <link rel="icon" type="image/png" sizes="96x96" href="/favicon.png">
    <meta name="description" content="${escape(description)}">
    <meta name="robots" content="index,follow,max-image-preview:large">
    <link rel="canonical" href="${url}">
    ${[...languages, 'x-default'].map((code) => `<link rel="alternate" hreflang="${code}" href="${origin + path(code === 'sv' ? 'sv' : 'en', page)}">`).join('\n    ')}
    <link rel="stylesheet" href="/handbook/style.css">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="Factory Empire">
    <meta property="og:locale" content="${t('en_US', 'sv_SE')}">
    <meta property="og:url" content="${url}">
    <meta property="og:title" content="${escape(shareTitle)}">
    <meta property="og:description" content="${escape(shareDescription)}">
    <meta property="og:image" content="${shareImage}">
    <meta property="og:image:type" content="image/png">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:image:alt" content="${t('Factory Empire foundry beside a river at sunset', 'Factory Empire med ett gjuteri vid en flod i solnedgången')}">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escape(shareTitle)}">
    <meta name="twitter:description" content="${escape(shareDescription)}">
    <meta name="twitter:image" content="${shareImage}">
    <script type="application/ld+json">${JSON.stringify(schema).replaceAll('<', '\\u003c')}</script>`;

  function content() {
    switch (page) {
      case 'home':
        return `${image('factory.jpg', t('Conveyors carry materials between workshops in Factory Empire.', 'Transportband fraktar material mellan verkstäder i Factory Empire.'))}
        <h2>${t('How do I start?', 'Hur börjar jag?')}</h2>
        <p>${t(
          'Sign in with Google or email and choose New game. Start with the campaign to learn how to turn logs into planks. In Sandbox you can unlock all technologies from the start.',
          'Logga in med Google eller e-post och välj Nytt spel. Börja med kampanjen för att lära dig såga stockar till plankor. I sandlådan kan du låsa upp all teknik från början.',
        )}</p>
        <h2>${t('Can I play without installing anything?', 'Måste jag installera spelet?')}</h2>
        <p>${t(
          'Yes. The game runs in your browser with JavaScript enabled. The guides and recipe tables are public and work without a player account.',
          'Nej. Spelet körs direkt i webbläsaren med JavaScript aktiverat. Guider och recept är öppna för alla, även utan spelkonto.',
        )}</p>
        <h2>${t('Can I switch computers?', 'Kan jag byta dator?')}</h2>
        <p>${t(
          'Yes. Verify your email and wait for Cloud Synced in the saves menu before switching. Use the same account on both devices.',
          'Ja. Verifiera din e-post och vänta tills det står Molnsynkad under Sparfiler innan du byter. Använd samma konto på båda enheterna.',
        )}</p>`;
      case 'play':
        return `<h2>${t('Campaign', 'Kampanj')}</h2><p>${t('Build a settlement one mission at a time. The first rewards give you cash and research points for your next production line.', 'Bygg upp ett samhälle ett uppdrag i taget. De första belöningarna ger pengar och forskningspoäng till nästa produktionslinje.')} ${link('guide')} →</p>
        <h2>${t('Sandbox', 'Sandlåda')}</h2><p>${t('Test a layout before you spend money in your campaign. Select instant building and unlimited money to compare two conveyor routes side by side.', 'Testa en fabrik innan du investerar i kampanjen. Välj direktbygge och obegränsat med pengar för att jämföra två transportvägar sida vid sida.')}</p>
        <h2>${t('Challenges', 'Utmaningar')}</h2><p>${t('Pick a timed goal. For a rail challenge, plan where the station will load cargo and where the train can reach its destination.', 'Välj ett mål med tidsgräns. I en järnvägsutmaning behöver du planera var tåget lastas och hur det når sitt mål.')}</p>
        <h2>${t('Continue on another device', 'Fortsätt på en annan enhet')}</h2><p>${t('Open Saves on the original device. If a world is local only, connect to the internet, verify your email and select Sync. Wait for Cloud Synced. On the second device, sign in with the same account and select Load game.', 'Öppna Sparfiler på den första enheten. Om världen bara finns lokalt, anslut till internet, verifiera din e-post och välj Synka. Vänta på Molnsynkad. Logga sedan in med samma konto på den andra enheten och välj Ladda spel.')}</p>`;
      case 'guide':
        return `<h2>01 / ${building('lumberjack_hut')}</h2>
        <p>${t('Look for a forest inside your land. Place the hut near the trees. It costs $60 and needs two workers. Build a Small Cottage and collect 20 logs to finish the first mission.', 'Leta upp skog på din mark. Bygg stugan nära träden. Den kostar $60 och behöver två arbetare. Bygg även en bostad och samla 20 stockar för att klara det första uppdraget.')}</p>
        ${image('city.webp', t('The build menu and the first campaign mission beside the map.', 'Byggmenyn och kampanjens första uppdrag vid kartan.'), 1366, 850)}
        <h2>02 / ${building('sawmill')}</h2>
        <p>${t('Build a sawmill and a small warehouse. Route logs to the mill and give the planks an exit to storage. Each cycle uses two logs and makes three planks. Ten cycles reach the goal of 30 planks.', 'Bygg ett sågverk och ett litet lager. Led stockarna till sågverket och ordna en väg ut till lagret. Två stockar blir tre plankor. Efter tio cykler har du nått målet på 30 plankor.')}</p>
        <p>${link('production', t('Look up the next recipe', 'Hitta nästa recept'))} →</p>`;
      case 'buildings': {
        const categories = [...new Set(BUILDING_LIST.map((b) => b.category))];
        const names: Record<string, string> = {
          extraction: t('Extraction', 'Utvinning'),
          processing: t('Processing', 'Förädling'),
          manufacturing: t('Manufacturing', 'Tillverkning'),
          agriculture: t('Agriculture', 'Jordbruk'),
          infrastructure: t('Infrastructure', 'Infrastruktur'),
          commercial: t('Trade', 'Handel'),
          residential: t('Housing', 'Bostäder'),
          storage: t('Storage', 'Lager'),
          transportation: t('Transport', 'Transport'),
        };
        return `<div class="jump">${categories.map((c) => `<a href="#${c}">${names[c]}</a>`).join('')}</div>
        ${categories
          .map(
            (c) =>
              `<h2 id="${c}">${names[c]}</h2>${BUILDING_LIST.filter((b) => b.category === c)
                .map(
                  (b) => `
          <article id="${b.id}"><h3>${building(b.id)}</h3>
          <p>${escape(getBuildingDesc(b.id, lang))}</p>
          <strong>$${b.cost} · ${b.workersRequired} ${t('workers', 'arbetare')} · ${t('Era', 'Epok')} ${b.eraRequired}${requirements(b.techRequired)}</strong></article>`,
                )
                .join('')}`,
          )
          .join('')}`;
      }
      case 'production': {
        const items = (list: (typeof RECIPES)[number]['inputs']) =>
          list.map((i) => `${i.qty} × ${escape(getItemName(i.itemId, lang))}`).join(' + ');
        return `<p>${t('For 45 planks per minute, a sawmill must run 15 four-second cycles. Supply 30 logs per minute and keep the output clear. These figures assume full efficiency.', 'För 45 plankor per minut behöver sågverket hinna 15 cykler på fyra sekunder. Mata in 30 stockar per minut och håll utgången fri. Beräkningen gäller vid full effektivitet.')}</p>
        <table><thead><tr><th>${t('Building', 'Byggnad')}</th><th>${t('Input', 'In')}</th><th>${t('Output', 'Ut')}</th><th>${t('Time', 'Tid')}</th></tr></thead>
        <tbody>${RECIPES.map((r) => `<tr><td><a href="${path(lang, 'buildings')}#${r.buildingId}">${building(r.buildingId)}</a>${requirements(r.techRequired)}</td><td data-label="${t('Input', 'In')}">${items(r.inputs) || '—'}</td><td data-label="${t('Output', 'Ut')}">${items(r.outputs)}</td><td data-label="${t('Time', 'Tid')}">${r.durationSec.toLocaleString(lang)} s</td></tr>`).join('')}</tbody></table>`;
      }
      case 'automation':
        return `<h2>${t('Follow the first empty belt', 'Följ det första tomma bandet')}</h2>
        <p>${t('Start at the machine waiting for material and work backwards. A full belt next to an empty belt often points to a turn facing the wrong way. If the entire line is full, check the destination for free storage.', 'Börja vid maskinen som väntar på material och följ bandet bakåt. Ett fullt band intill ett tomt band kan betyda att en sväng är felvänd. Om hela bandet är fullt, kontrollera att det finns plats i lagret.')}</p>
        <h2>${t('Cross a road', 'Korsa en väg')}</h2>
        <p>${t('Place a ramp before the road, run an underground belt beneath it and place a second ramp on the other side. Use the underground overlay to inspect the route.', 'Placera en ramp före vägen, dra ett underjordiskt band under den och placera en ny ramp på andra sidan. Välj den underjordiska kartvyn för att granska sträckan.')}</p>
        <h2>${t('Check power and water', 'Kontrollera el och vatten')}</h2>
        <p>${t('Select an underground power cable to see the electricity grid. Select a pipe to see the water network. Press Escape when you are done to return to your last manual layer.', 'Välj en underjordisk elkabel för att se elnätet eller ett vattenrör för att se vattennätet. Tryck på Escape när du är klar för att återgå till din senaste manuella kartvy.')}</p>`;
      case 'updates':
        return `<h2>${t('Recent changes', 'Senaste ändringarna')}</h2>
        <p>${t('Each world now has its own autosave. The toolbar adapts to your window width. Choosing a pipe or a cable shows its network automatically.', 'Varje värld har nu en egen autosparning. Toppfältet anpassar sig till fönstret. När du väljer rör eller kabel visas rätt nät automatiskt.')}</p>
        ${image('levels.webp', t('A factory building at five upgrade levels.', 'En fabriksbyggnad i fem uppgraderingsnivåer.'))}
        <h2>v${LATEST_RELEASE.version} · ${LATEST_RELEASE.date}</h2><ul>${LATEST_RELEASE[lang].highlights
          .slice(0, 3)
          .map((h) => `<li>${escape(h)}</li>`)
          .join('')}</ul>`;
    }
  }
  const body = `<main class="handbook" id="about">
    <nav><a href="${home}" class="brand">Factory Empire</a><a href="${path(other, page)}" hreflang="${other}" lang="${other}">${t('Svenska', 'English')}</a></nav>
    <div class="jump">${pages
      .slice(1)
      .map((key) => link(key))
      .join('')}</div>
    <h1>${escape(title)}</h1><p class="lead">${escape(description)}</p>
    <a class="launch" href="${home}#root">${t('Play Factory Empire', 'Spela Factory Empire')} →</a>
    ${content()}
    <footer>${link('home')} · ${link('guide')} · ${link('updates')}</footer>
  </main>`;
  return { head, body };
}

export function publicFiles() {
  const files = new Map<string, string>();
  const entries: string[] = [];
  for (const lang of languages) {
    for (const page of pages) {
      const route = path(lang, page);
      entries.push(`  <url><loc>${origin + route}</loc></url>`);
      if (page === 'home') continue;
      const { head, body } = handbook(lang, page);
      files.set(
        route.slice(1) + 'index.html',
        `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
${head}</head><body style="margin:0;background:#211413">${body}</body></html>`,
      );
    }
  }
  files.set(
    'sitemap.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join('\n')}
</urlset>\n`,
  );
  return files;
}
