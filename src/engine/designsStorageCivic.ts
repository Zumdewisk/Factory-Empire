import { drawChimney, shadeHex } from './buildingRenderer';
import { BuildingDesignContext } from './designPrimitives';

export function drawStorageRetailHousing(d: BuildingDesignContext): number | null {
  const {
    ctx,
    z,
    b,
    running,
    animRunning,
    timeSec,
    outline,
    isoPt,
    drawLocalPoly,
    drawLocalBox,
    drawLocalGable,
    drawLocalSawtooth,
    drawLocalPipe,
    drawLocalVentFan,
    drawLocalWallPanel,
    drawLocalCrate,
    drawPadBase,
    drawCylinderAt,
  } = d;

  switch (b.defId) {
    // ================= STORAGE (7) =================
    case 'grain_silo': {
      // 1x1 Vertical steel grain silo + elevator auger tube + discharge chute + grain sacks
      drawPadBase('#555046', '#7A7263');

      const cylParts: Array<{ depth: number; draw: () => number }> = [
        {
          depth: isoPt(-0.08, -0.06, 0).depth,
          draw: () => {
            const p = drawCylinderAt(-0.08, -0.06, 0, 10.5, 5.6, 26, '#B8AE9A', '#D6CCB8', 8);
            // Corrugation seam rings around silo
            if (z >= 0.55) {
              ctx.strokeStyle = 'rgba(26, 28, 32, 0.32)';
              ctx.lineWidth = Math.max(0.7, 0.9 * z);
              for (const hOff of [7, 14, 21]) {
                ctx.beginPath();
                ctx.ellipse(p.x, p.y - hOff * z, 10.2 * z, 5.1 * z, 0, 0.1, Math.PI - 0.1);
                ctx.stroke();
              }
            }
            return p.y - 34 * z;
          },
        },
        {
          depth: isoPt(0.28, 0.24, 0).depth,
          draw: () => {
            // Side grain auger elevator leg
            const base = isoPt(0.28, 0.24, 0);
            const top = isoPt(0.22, 0.18, 31);
            drawLocalPipe(
              [
                [0.28, 0.24, 2],
                [0.24, 0.2, 31],
                [-0.08, -0.06, 33],
              ],
              2.2,
              '#858E99',
              '#C4CDD6'
            );
            // Discharge hopper box at base
            drawLocalBox(0.16, 0.14, 0.38, 0.36, 0, 5, '#9E7852', '#7A5A3C', '#5C432B', 'wood');
            return Math.min(base.y, top.y) - 4 * z;
          },
        },
      ];
      cylParts.sort((a, c) => a.depth - c.depth);
      let topY = Infinity;
      for (const p of cylParts) topY = Math.min(topY, p.draw());

      // Grain sack pallet
      drawLocalCrate(-0.28, 0.3, 0, 0.2, 3.5, '#C4B188');
      return topY - 4 * z;
    }

    case 'liquid_storage_tank': {
      // 2x2 Pressurized cylindrical tank inside concrete bund + safety spiral catwalk + manifold valves
      drawPadBase('#3D464F', '#5E6B78');
      // Containment bund curb
      drawLocalBox(-0.88, -0.88, 0.88, 0.88, 0, 2.5, '#68737E', '#505963', '#3A414A', 'stone', outline);

      // Tank cylinder
      const tankPt = drawCylinderAt(-0.08, -0.08, 2.5, 17, 9.2, 22, '#B6C0CA', '#DCE2E8', 4.5);

      // Hazard / level band around tank
      if (z >= 0.55) {
        ctx.strokeStyle = '#C49A57';
        ctx.lineWidth = Math.max(1.2, 1.8 * z);
        ctx.beginPath();
        ctx.ellipse(tankPt.x, tankPt.y - 13 * z, 16.8 * z, 8.6 * z, 0, 0.15, Math.PI - 0.15);
        ctx.stroke();
      }

      // Rooftop inspection rail & vent valve
      drawLocalBox(-0.26, -0.24, 0.12, 0.12, 27.5, 3, '#7E8A96', '#58636E', '#3E4750', 'metal');
      drawLocalPipe(
        [
          [-0.08, -0.08, 29],
          [0.54, -0.08, 24],
          [0.54, 0.54, 4],
          [0.78, 0.54, 4],
        ],
        2.1,
        '#9BA6AF',
        '#DCE2E8'
      );

      // Pump & gauge skid on front-right apron
      drawLocalBox(0.46, 0.34, 0.8, 0.72, 2.5, 5.5, '#647280', '#48535E', '#323A42', 'metal');
      const vPt = isoPt(0.64, 0.54, 9);
      ctx.fillStyle = '#C46F65';
      ctx.beginPath();
      ctx.arc(vPt.x, vPt.y, 1.8 * z, 0, Math.PI * 2);
      ctx.fill();

      return tankPt.y - 31 * z;
    }

    case 'small_warehouse': {
      // 2x2 Timber & masonry warehouse with raised dock, twin bay doors, crates & lantern
      drawPadBase('#4A453F', '#6B6359');
      // Raised stone dock deck
      drawLocalBox(-0.84, -0.82, 0.84, 0.82, 0, 3, '#7C746B', '#5E574F', '#47423C', 'stone');
      const hall = drawLocalBox(-0.82, -0.8, 0.82, 0.42, 3, 15, '#91785E', '#6E5A46', '#524232', 'wood', outline);
      const roofY = drawLocalGable(-0.84, -0.82, 0.84, 0.44, 18, 8, '#7A634C', '#6E5A46', true, '#4D3D2E');

      // Dual shutter bay doors on front (+v) wall
      drawLocalWallPanel(-0.56, 0.425, -0.1, 0.425, 3, 13, '#2D353E', '#171D24');
      drawLocalWallPanel(0.12, 0.425, 0.58, 0.425, 3, 13, '#2D353E', '#171D24');

      // Dock apron crates & barrels
      drawLocalCrate(-0.58, 0.62, 3, 0.24, 4.5, '#B38656');
      drawLocalCrate(-0.3, 0.64, 3, 0.2, 3.8, '#916B43');
      drawLocalCrate(0.56, 0.6, 3, 0.22, 4.2, '#86B88A');

      // Dock lamp glow
      const lampPt = isoPt(0, 0.45, 15);
      ctx.fillStyle = running ? '#E5B756' : '#687580';
      ctx.beginPath();
      ctx.arc(lampPt.x, lampPt.y, 1.8 * z, 0, Math.PI * 2);
      ctx.fill();

      return Math.min(hall.topY, roofY) - 6 * z;
    }

    case 'large_warehouse': {
      // 3x2 Freight warehouse: twin sawtooth bays + 3 loading shutters + roof fans + yard pallet racks
      drawPadBase('#43474D', '#676D75');
      drawLocalBox(-1.38, -0.88, 1.38, 0.88, 0, 2.8, '#6B727A', '#52585E', '#3C4147', 'stone');
      const hall = drawLocalBox(-1.34, -0.84, 1.34, 0.46, 2.8, 17, '#7D746A', '#5D564E', '#443E38', 'metal', outline);
      const roofY = drawLocalSawtooth(-1.34, -0.84, 1.34, 0.46, 19.8, 3, 6.5, '#686158', '#8FA9BA', true);

      // 3 freight bay doors along front wall
      for (const uPos of [-0.9, 0, 0.9]) {
        drawLocalWallPanel(uPos - 0.28, 0.465, uPos + 0.28, 0.465, 2.8, 13.5, '#252D36', '#101419');
      }

      // Roof exhaust ventilators
      drawLocalVentFan(-0.7, -0.2, 23, 3.4, '#35414B', '#9BA6AF');
      drawLocalVentFan(0.7, -0.2, 23, 3.4, '#35414B', '#9BA6AF');

      // Apron pallets & tarp stacks
      drawLocalCrate(-1.05, 0.68, 2.8, 0.26, 4.5, '#C49A57');
      drawLocalCrate(0.18, 0.68, 2.8, 0.24, 4.0, '#78A987');
      drawLocalCrate(1.05, 0.66, 2.8, 0.28, 5.0, '#8A6746');

      return Math.min(hall.topY, roofY) - 6 * z;
    }

    case 'industrial_storage': {
      // 3x3 Era 5 Automated High-Bay Depot: dual racked bays + traveling overhead crane + control pod
      drawPadBase('#2F3740', '#4F5C6B');
      drawLocalBox(-1.38, -1.38, 1.38, 1.38, 0, 2.5, '#545F6B', '#3E4750', '#2B3238', 'stone');

      // High-bay main storage hall (back/left)
      const hall = drawLocalBox(-1.34, -1.34, 0.48, 0.62, 2.5, 24, '#667485', '#46505C', '#323A44', 'metal', outline);
      drawLocalBox(-1.2, -1.2, 0.34, 0.46, 26.5, 3.5, '#798899', '#53606E', '#3A444F', 'metal');

      // Right-hand automated crane yard with animated trolley
      drawLocalBox(0.56, -1.28, 1.3, 1.24, 2.5, 2, '#414B56', '#303740', '#22282E', 'metal');
      // Gantry pillars & bridge rails
      for (const lv of [-1.18, 1.14]) {
        drawLocalPipe(
          [
            [0.62, lv, 4.5],
            [0.62, lv, 22],
            [1.24, lv, 22],
            [1.24, lv, 4.5],
          ],
          1.9,
          '#C49A57',
          '#E5C27D'
        );
      }
      drawLocalPipe(
        [
          [0.62, -1.18, 22],
          [0.62, 1.14, 22],
        ],
        1.6,
        '#9BA6AF'
      );
      drawLocalPipe(
        [
          [1.24, -1.18, 22],
          [1.24, 1.14, 22],
        ],
        1.6,
        '#9BA6AF'
      );

      // Moving overhead bridge trolley
      const trolleyV = animRunning ? Math.sin(timeSec * 1.4) * 0.78 : 0.1;
      drawLocalBox(0.58, trolleyV - 0.18, 1.28, trolleyV + 0.18, 21.5, 3.2, '#D9A84E', '#B38534', '#856122', 'metal');

      // Stacked shipping containers on front yard
      drawLocalBox(-1.12, 0.76, -0.42, 1.2, 2.5, 6.5, '#86B88A', '#628C66', '#466649', 'metal');
      drawLocalBox(-0.26, 0.78, 0.38, 1.2, 2.5, 6.5, '#C49A57', '#94723D', '#6B522B', 'metal');
      drawLocalBox(0.68, -0.32, 1.18, 0.38, 4.5, 6.0, '#7498B3', '#526F85', '#3B5161', 'metal');

      return hall.topY - 8 * z;
    }

    case 'refrigerated_storage': {
      // 2x2 Insulated Cold Storage: bright insulated metal shell, dock seals, twin condenser fans + frost lines
      drawPadBase('#3D4D59', '#5F778A');
      drawLocalBox(-0.86, -0.86, 0.86, 0.86, 0, 2.5, '#687E8F', '#4E606E', '#384652', 'stone');
      const cold = drawLocalBox(-0.82, -0.82, 0.82, 0.56, 2.5, 16.5, '#B4CCD9', '#7593A6', '#566E7D', 'metal', outline);
      // Insulated parapet roof trim
      drawLocalBox(-0.84, -0.84, 0.84, 0.58, 19, 2.2, '#DCE9F0', '#96B2C4', '#6E8899', 'metal');

      // Dual rooftop industrial chiller condenser banks with spinning fans
      drawLocalBox(-0.62, -0.58, 0.62, 0.18, 21.2, 4, '#7E909E', '#586773', '#3F4B54', 'metal');
      drawLocalVentFan(-0.32, -0.2, 25.4, 4.2, '#35414B', '#9CCAE8');
      drawLocalVentFan(0.32, -0.2, 25.4, 4.2, '#35414B', '#9CCAE8');

      // Insulated vertical coolant lines
      drawLocalPipe(
        [
          [0.6, 0.18, 22],
          [0.85, 0.18, 22],
          [0.85, 0.18, 3],
        ],
        1.8,
        '#76C7E8',
        '#C4EBFA'
      );

      // Dock seal bay doors on front
      drawLocalWallPanel(-0.56, 0.565, -0.1, 0.565, 2.5, 13, '#1D252D', '#5CA4D6');
      drawLocalWallPanel(0.12, 0.565, 0.58, 0.565, 2.5, 13, '#1D252D', '#5CA4D6');

      return cold.topY - 8 * z;
    }

    case 'distribution_center': {
      // 3x2 Logistics Distribution Center: central dispatch tower, left/right covered dock wings, sorted crates
      drawPadBase('#424952', '#646F7D');
      drawLocalBox(-1.4, -0.88, 1.4, 0.88, 0, 2.6, '#626C78', '#4A525C', '#353B42', 'stone');

      // Central tall dispatch hall
      const center = drawLocalBox(-0.52, -0.78, 0.52, 0.56, 2.6, 20, '#8A7B61', '#665C4B', '#4A4336', 'metal', outline);
      const centerRoof = drawLocalGable(-0.56, -0.82, 0.56, 0.6, 22.6, 7, '#6D7A87', '#58616B', true);

      // Left & right shipping wings
      const leftW = drawLocalBox(-1.32, -0.68, -0.52, 0.5, 2.6, 13, '#76828F', '#58616B', '#414850', 'metal');
      const rightW = drawLocalBox(0.52, -0.68, 1.32, 0.5, 2.6, 13, '#76828F', '#58616B', '#414850', 'metal');

      // Overhanging dock awnings on both wings
      for (const [uA, uB] of [
        [-1.3, -0.56],
        [0.56, 1.3],
      ]) {
        const a0 = isoPt(uA, 0.5, 11);
        const a1 = isoPt(uB, 0.5, 11);
        const a2 = isoPt(uB, 0.72, 8.5);
        const a3 = isoPt(uA, 0.72, 8.5);
        drawLocalPoly([a0, a1, a2, a3], '#C49A57', '#1D252D', 0.8);
      }

      // Beacon light on dispatch gable peak
      const bPt = isoPt(0, -0.1, 29.8);
      ctx.fillStyle = running ? '#86B88A' : '#687580';
      ctx.beginPath();
      ctx.arc(bPt.x, bPt.y, 2.0 * z, 0, Math.PI * 2);
      ctx.fill();

      // Crates on apron
      drawLocalCrate(-1.02, 0.72, 2.6, 0.24, 4, '#C49A57');
      drawLocalCrate(0.95, 0.72, 2.6, 0.24, 4, '#86B88A');

      return Math.min(center.topY, centerRoof, leftW.topY, rightW.topY) - 6 * z;
    }

    // ================= COMMERCIAL (6) =================
    case 'general_store': {
      // 1x1 Classic General Store: timber porch, striped shop awning, display crates & barrel
      drawPadBase('#5B5349', '#7D7265');
      const shop = drawLocalBox(-0.4, -0.4, 0.4, 0.34, 0, 14, '#B55B45', '#8C6D4F', '#6B523B', 'wood', outline);
      const roofY = drawLocalGable(-0.43, -0.43, 0.43, 0.37, 14, 7, '#A6523D', '#8C6D4F', true);

      // Front awning
      const aw0 = isoPt(-0.36, 0.34, 8.5);
      const aw1 = isoPt(0.36, 0.34, 8.5);
      const aw2 = isoPt(0.36, 0.48, 5.8);
      const aw3 = isoPt(-0.36, 0.48, 5.8);
      drawLocalPoly([aw0, aw1, aw2, aw3], '#C49A57', '#1D252D', 0.8);

      // Lit storefront window & crates
      drawLocalWallPanel(-0.24, 0.345, 0.24, 0.345, 2.5, 6.8, '#E5C27D', '#2D2218');
      drawLocalCrate(-0.24, 0.44, 0, 0.16, 3.2, '#9C734B');
      drawLocalCrate(0.22, 0.44, 0, 0.16, 3.2, '#78A987');

      return Math.min(shop.topY, roofY) - 8 * z;
    }

    case 'bakery_shop': {
      // 1x1 Brick Pastry Boutique (distinct from Bakery factory): warm glazed storefront, scalloped awning, brass sign
      drawPadBase('#61564A', '#857666');
      const box = drawLocalBox(-0.38, -0.4, 0.38, 0.34, 0, 14.5, '#C78E5A', '#A1744F', '#7A5639', 'brick', outline);
      const roofY = drawLocalGable(-0.42, -0.42, 0.42, 0.38, 14.5, 7.5, '#B8724B', '#A1744F', true);

      // Chimney puffing warm bread scent
      const chPt = isoPt(-0.18, -0.18, 18);
      drawChimney(ctx, chPt.x, chPt.y, 3.2, 9, z, running, timeSec, b.x, '#594235');

      // Awning + lit pastry window + outdoor bread display cart
      const aw0 = isoPt(-0.34, 0.34, 8.5);
      const aw1 = isoPt(0.34, 0.34, 8.5);
      const aw2 = isoPt(0.34, 0.48, 6);
      const aw3 = isoPt(-0.34, 0.48, 6);
      drawLocalPoly([aw0, aw1, aw2, aw3], '#C46F65', '#1D252D', 0.8);
      drawLocalWallPanel(-0.26, 0.345, 0.26, 0.345, 2.5, 7, '#F2C977', '#38261B');
      drawLocalCrate(0.18, 0.44, 0, 0.18, 3.0, '#D49B38');

      return Math.min(box.topY, roofY, chPt.y - 10 * z) - 6 * z;
    }

    case 'grocery_store': {
      // 2x2 Neighborhood Grocery: glass-front market hall, green produce awning, outdoor produce stalls, chiller box
      drawPadBase('#525C50', '#748271');
      const hall = drawLocalBox(-0.84, -0.82, 0.84, 0.46, 0, 16, '#82A67D', '#5C7A58', '#42593F', 'brick', outline);
      const roofY = drawLocalGable(-0.86, -0.84, 0.86, 0.48, 16, 7.5, '#688764', '#5C7A58', true);

      // Rooftop refrigeration unit
      drawLocalBox(0.24, -0.58, 0.68, -0.12, 17, 4, '#8A95A1', '#65707A', '#4A535C', 'metal');
      drawLocalVentFan(0.46, -0.35, 21.2, 3.3, '#35414B', '#9BA6AF');

      // Glass display facade & green striped canopy
      drawLocalWallPanel(-0.62, 0.465, 0.62, 0.465, 2, 8.5, '#E8CA82', '#263024');
      const aw0 = isoPt(-0.74, 0.46, 10.5);
      const aw1 = isoPt(0.74, 0.46, 10.5);
      const aw2 = isoPt(0.74, 0.68, 7.5);
      const aw3 = isoPt(-0.74, 0.68, 7.5);
      drawLocalPoly([aw0, aw1, aw2, aw3], '#78A987', '#1D252D', 0.8);

      // Outdoor fresh produce crates (apples, greens, wheat)
      drawLocalCrate(-0.56, 0.66, 0, 0.24, 3.6, '#C46F65');
      drawLocalCrate(-0.18, 0.66, 0, 0.24, 3.6, '#86B88A');
      drawLocalCrate(0.22, 0.66, 0, 0.24, 3.6, '#C49A57');

      return Math.min(hall.topY, roofY) - 6 * z;
    }

    case 'furniture_store': {
      // 2x2 Furniture Showroom: large vitrine glass bay, warm timber beams, rooftop showroom sign & terrace
      drawPadBase('#594D43', '#7D6D5E');
      const main = drawLocalBox(-0.84, -0.82, 0.84, 0.56, 0, 17, '#A67554', '#7D583F', '#5E412D', 'wood', outline);
      const roofY = drawLocalGable(-0.86, -0.84, 0.86, 0.58, 17, 8, '#8C6245', '#7D583F', true, '#4D3422');

      // Double-height lit showroom glass panels
      drawLocalWallPanel(-0.64, 0.565, -0.06, 0.565, 2, 13, '#DFBE7B', '#3D2B1E');
      drawLocalWallPanel(0.08, 0.565, 0.64, 0.565, 2, 13, '#DFBE7B', '#3D2B1E');

      // Showroom timber sign board over entrance
      drawLocalBox(-0.42, 0.46, 0.42, 0.62, 13.5, 4, '#C49A57', '#9C7842', '#70552D', 'wood');

      // Outdoor display bench & wooden cabinet crate
      drawLocalBox(-0.52, 0.68, 0.04, 0.86, 0, 3.5, '#C49668', '#966D46', '#6E4F32', 'wood');
      drawLocalCrate(0.46, 0.72, 0, 0.24, 4.5, '#B58356');

      return Math.min(main.topY, roofY) - 6 * z;
    }

    case 'clothing_store': {
      // 2x1 Apparel Boutique: slate-blue mansard townhouse, tailored display windows, canopy & awning
      drawPadBase('#4A535E', '#6C798A');
      const shop = drawLocalBox(-0.88, -0.38, 0.88, 0.34, 0, 15.5, '#7391AD', '#4F657A', '#394A59', 'brick', outline);
      const roofY = drawLocalGable(-0.9, -0.4, 0.9, 0.36, 15.5, 6.5, '#58718A', '#4F657A', true);

      // Boutique canopy & illuminated vitrine windows
      drawLocalWallPanel(-0.68, 0.345, -0.1, 0.345, 2, 9.5, '#E5C27D', '#1D252D');
      drawLocalWallPanel(0.1, 0.345, 0.68, 0.345, 2, 9.5, '#E5C27D', '#1D252D');
      const aw0 = isoPt(-0.78, 0.34, 10.5);
      const aw1 = isoPt(0.78, 0.34, 10.5);
      const aw2 = isoPt(0.78, 0.47, 7.8);
      const aw3 = isoPt(-0.78, 0.47, 7.8);
      drawLocalPoly([aw0, aw1, aw2, aw3], '#C49A57', '#1D252D', 0.8);

      return Math.min(shop.topY, roofY) - 8 * z;
    }

    case 'shopping_center': {
      // 3x2 Era 4 Grand Emporium: stepped limestone & glass atrium, vaulted glass skylight, portico & rooftop HVAC
      drawPadBase('#434A52', '#687380');
      drawLocalBox(-1.4, -0.9, 1.4, 0.9, 0, 2.5, '#78828F', '#59616B', '#3E444D', 'stone');

      // Main 2-tier emporium block
      const hall = drawLocalBox(-1.32, -0.82, 1.32, 0.62, 2.5, 21, '#8B97A6', '#636D7A', '#464E59', 'glass', outline);
      // Vaulted skylight gallery along roof center
      const skyY = drawLocalSawtooth(-0.96, -0.52, 0.96, 0.32, 23.5, 3, 5.5, '#596675', '#9BC8DE', true);

      // Projecting grand front portico
      drawLocalBox(-0.62, 0.54, 0.62, 0.84, 2.5, 11.5, '#C49A57', '#78828F', '#555D69', 'stone');
      drawLocalWallPanel(-0.46, 0.845, 0.46, 0.845, 2.5, 10.5, '#E5C27D', '#1D252D');

      // Twin rooftop HVAC units
      drawLocalVentFan(-1.08, -0.4, 24, 3.2, '#35414B', '#9BA6AF');
      drawLocalVentFan(1.08, -0.4, 24, 3.2, '#35414B', '#9BA6AF');

      return Math.min(hall.topY, skyY) - 6 * z;
    }

    // ================= RESIDENTIAL (2) =================
    case 'worker_housing': {
      // 2x2 Worker Barracks: dual parallel brick rowhouse wings flanking a cobblestone courtyard
      drawPadBase('#4E4B46', '#706B63');
      // Wing A (back-left) & Wing B (front-right) sorted back-to-front by center depth
      const wings: Array<{ depth: number; draw: () => number }> = [
        {
          depth: isoPt(0, -0.46, 0).depth,
          draw: () => {
            const wA = drawLocalBox(-0.84, -0.82, 0.84, -0.14, 0, 15, '#8A7566', '#7A685B', '#594C43', 'brick', outline);
            const rA = drawLocalGable(-0.86, -0.84, 0.86, -0.12, 15, 7, '#594C43', '#7A685B', true);
            const chA = isoPt(-0.35, -0.48, 20);
            drawChimney(ctx, chA.x, chA.y, 3.2, 8, z, true, timeSec, b.x, '#4A3F38');
            drawLocalWallPanel(-0.56, -0.135, -0.16, -0.135, 4, 8, '#E5C27D', '#2D241E');
            drawLocalWallPanel(0.16, -0.135, 0.56, -0.135, 4, 8, '#E5C27D', '#2D241E');
            return Math.min(wA.topY, rA, chA.y - 9 * z);
          },
        },
        {
          depth: isoPt(0, 0.46, 0).depth,
          draw: () => {
            const wB = drawLocalBox(-0.84, 0.16, 0.84, 0.82, 0, 15, '#8A7566', '#7A685B', '#594C43', 'brick', outline);
            const rB = drawLocalGable(-0.86, 0.14, 0.86, 0.84, 15, 7, '#594C43', '#7A685B', true);
            const chB = isoPt(0.35, 0.48, 20);
            drawChimney(ctx, chB.x, chB.y, 3.2, 8, z, true, timeSec, b.y, '#4A3F38');
            drawLocalWallPanel(-0.56, 0.825, -0.16, 0.825, 4, 8, '#E5C27D', '#2D241E');
            drawLocalWallPanel(0.16, 0.825, 0.56, 0.825, 4, 8, '#E5C27D', '#2D241E');
            return Math.min(wB.topY, rB, chB.y - 9 * z);
          },
        },
      ];
      wings.sort((a, c) => a.depth - c.depth);
      let topY = Infinity;
      for (const w of wings) topY = Math.min(topY, w.draw());
      return topY - 6 * z;
    }

    case 'advanced_residential_complex': {
      // 3x3 Era 6 Arcology Complex: sweeping tri-wing blue-silver glazed spire with warm golden-lit
      // interior atrium, central vertical shaft, suspended circular sky-deck, and needle pinnacle
      drawPadBase('#23313D', '#5D8AA8');

      const detailMode = z >= 0.45;
      const segs = detailMode ? 10 : 6;
      const baseElev = 4;
      const spireTopElev = 122;
      const needleTopElev = 140;

      // Helper to sample a closed radial ring in isometric local space
      const drawIsoDisc = (
        rad: number,
        elevBottom: number,
        elevTop: number,
        topCol: string,
        wallDark: string,
        wallLight: string,
        sides = 18,
        strokeCol?: string
      ) => {
        const botPts: ReturnType<typeof isoPt>[] = [];
        const topPts: ReturnType<typeof isoPt>[] = [];
        for (let i = 0; i < sides; i++) {
          const a = (i / sides) * Math.PI * 2;
          const lu = Math.cos(a) * rad;
          const lv = Math.sin(a) * rad;
          botPts.push(isoPt(lu, lv, elevBottom));
          topPts.push(isoPt(lu, lv, elevTop));
        }

        if (elevTop > elevBottom) {
          const wallQuads: Array<{ depth: number; draw: () => void }> = [];
          for (let i = 0; i < sides; i++) {
            const j = (i + 1) % sides;
            const b0 = botPts[i];
            const b1 = botPts[j];
            const t1 = topPts[j];
            const t0 = topPts[i];
            const cross = (b1.x - b0.x) * (t0.y - b0.y) - (b1.y - b0.y) * (t0.x - b0.x);
            if (cross <= 0) continue;
            const midDepth = (b0.depth + b1.depth) * 0.5;
            const shade = b1.x - b0.x < 0 && b1.y - b0.y >= 0 ? wallLight : wallDark;
            wallQuads.push({
              depth: midDepth,
              draw: () => drawLocalPoly([b0, b1, t1, t0], shade, strokeCol, 0.7),
            });
          }
          wallQuads.sort((a, c) => a.depth - c.depth);
          for (const q of wallQuads) q.draw();
        }

        drawLocalPoly(topPts, topCol, strokeCol, 0.8);
      };

      // 1. Waterfront promenade plinth & terraced park plaza inside the 3x3 pad
      drawIsoDisc(1.38, 0, baseElev, '#6B7D8C', '#34424F', '#4E6173', 20, outline || 'rgba(18, 26, 34, 0.75)');
      // Reflective waterfront ring around the tower base
      drawIsoDisc(1.28, baseElev, baseElev, '#215473', '#183C52', '#215473', 20, 'rgba(130, 210, 240, 0.42)');
      // Landscaped inner garden island & warm plaza deck
      drawIsoDisc(1.02, baseElev, baseElev + 1.2, '#4E7A5D', '#375442', '#476E55', 16, 'rgba(20, 28, 30, 0.5)');
      drawIsoDisc(0.78, baseElev + 1.2, baseElev + 1.2, '#8F7A5A', '#5C4D38', '#78664B', 14);

      // 2. Central elevator/atrium core + multi-tiered inner podium + suspended sky-decks
      const renderQueue: Array<{ depth: number; draw: () => void }> = [];

      // Helper to queue a tapered cylindrical/polygonal tower volume into the depth-sorted queue
      const queueTaperedVolume = (
        rBottom: number,
        rTop: number,
        eBottom: number,
        eTop: number,
        segsV: number,
        sides: number,
        litCol: string,
        darkCol: string,
        accentBandCol: string | null,
        floorBands = 0
      ) => {
        for (let cs = 0; cs < segsV; cs++) {
          const f0 = cs / segsV;
          const f1 = (cs + 1) / segsV;
          const e0 = eBottom + f0 * (eTop - eBottom);
          const e1 = eBottom + f1 * (eTop - eBottom);
          const r0 = rBottom + f0 * (rTop - rBottom);
          const r1 = rBottom + f1 * (rTop - rBottom);

          for (let k = 0; k < sides; k++) {
            const a0 = (k / sides) * Math.PI * 2;
            const a1 = ((k + 1) / sides) * Math.PI * 2;
            const p0 = isoPt(Math.cos(a0) * r0, Math.sin(a0) * r0, e0);
            const p1 = isoPt(Math.cos(a1) * r0, Math.sin(a1) * r0, e0);
            const p2 = isoPt(Math.cos(a1) * r1, Math.sin(a1) * r1, e1);
            const p3 = isoPt(Math.cos(a0) * r1, Math.sin(a0) * r1, e1);
            const cross = (p1.x - p0.x) * (p3.y - p0.y) - (p1.y - p0.y) * (p3.x - p0.x);
            if (cross <= 0) continue;

            const nx = p1.x - p0.x;
            const isLit = nx < -0.4;
            const isStrip = accentBandCol && k % 3 === 0 && detailMode;
            const col = isStrip ? accentBandCol : isLit ? litCol : darkCol;
            const depth = (p0.depth + p1.depth + p2.depth + p3.depth) * 0.25;
            renderQueue.push({
              depth,
              draw: () => {
                drawLocalPoly([p0, p1, p2, p3], col, 'rgba(15, 22, 29, 0.32)', 0.5);
                if (floorBands > 0 && detailMode) {
                  ctx.strokeStyle = 'rgba(255, 238, 190, 0.35)';
                  ctx.lineWidth = Math.max(0.5, 0.7 * z);
                  ctx.beginPath();
                  for (let fb = 1; fb <= floorBands; fb++) {
                    const ff = fb / (floorBands + 1);
                    ctx.moveTo(p0.x + (p3.x - p0.x) * ff, p0.y + (p3.y - p0.y) * ff);
                    ctx.lineTo(p1.x + (p2.x - p1.x) * ff, p1.y + (p2.y - p1.y) * ff);
                  }
                  ctx.stroke();
                }
              },
            });
          }
        }
      };

      const coreBase = baseElev + 1.2;
      // Three-tiered solid golden-glazed atrium podium filling the lower & mid space up to the sky-deck
      queueTaperedVolume(0.70, 0.53, coreBase, 22, detailMode ? 3 : 2, 12, '#DFAC48', '#9A6D22', '#52809E', 2);
      queueTaperedVolume(0.50, 0.35, 22, 41, detailMode ? 3 : 2, 12, '#EAC062', '#AC7C2C', '#4D7B99', 2);
      queueTaperedVolume(0.33, 0.25, 41, 56, detailMode ? 2 : 1, 12, '#D7B05C', '#93702A', '#5685A3', 2);
      // Central heavy structural shaft rising straight through the open atrium up into the spire
      queueTaperedVolume(0.24, 0.11, coreBase, 112, detailMode ? 6 : 4, detailMode ? 12 : 8, '#4E677A', '#263542', '#64A2C4', 1);

      // Helper to queue a suspended saucer/ring sky-deck around the central shaft
      const queueSkyDeck = (rad: number, elevBot: number, elevTop: number, rimGlowCol: string) => {
        const sides = 16;
        const botPts: ReturnType<typeof isoPt>[] = [];
        const midPts: ReturnType<typeof isoPt>[] = [];
        const topPts: ReturnType<typeof isoPt>[] = [];
        const elevMid = elevBot + (elevTop - elevBot) * 0.45;
        for (let i = 0; i < sides; i++) {
          const a = (i / sides) * Math.PI * 2;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          botPts.push(isoPt(ca * rad * 0.65, sa * rad * 0.65, elevBot));
          midPts.push(isoPt(ca * rad, sa * rad, elevMid));
          topPts.push(isoPt(ca * rad * 0.94, sa * rad * 0.94, elevTop));
        }

        // Bottom tapered saucer belly
        for (let i = 0; i < sides; i++) {
          const j = (i + 1) % sides;
          const p0 = botPts[i];
          const p1 = botPts[j];
          const p2 = midPts[j];
          const p3 = midPts[i];
          const cross = (p1.x - p0.x) * (p3.y - p0.y) - (p1.y - p0.y) * (p3.x - p0.x);
          if (cross <= 0) continue;
          const depth = (p0.depth + p1.depth + p2.depth + p3.depth) * 0.25;
          renderQueue.push({
            depth,
            draw: () => drawLocalPoly([p0, p1, p2, p3], '#7A8E9E', 'rgba(20, 28, 36, 0.4)', 0.6),
          });
        }

        // Upper glazed observation band
        for (let i = 0; i < sides; i++) {
          const j = (i + 1) % sides;
          const p0 = midPts[i];
          const p1 = midPts[j];
          const p2 = topPts[j];
          const p3 = topPts[i];
          const cross = (p1.x - p0.x) * (p3.y - p0.y) - (p1.y - p0.y) * (p3.x - p0.x);
          if (cross <= 0) continue;
          const depth = (p0.depth + p1.depth + p2.depth + p3.depth) * 0.25;
          renderQueue.push({
            depth,
            draw: () => drawLocalPoly([p0, p1, p2, p3], rimGlowCol, '#DCE8F2', 0.7),
          });
        }

        // Deck roof
        const roofCenterDepth = isoPt(0, 0, elevTop).depth;
        renderQueue.push({
          depth: roofCenterDepth,
          draw: () => drawLocalPoly(topPts, '#D6E2EC', '#5E7285', 0.75),
        });
      };

      // Mid-level main circular observation sky-deck & upper structural collar ring
      queueSkyDeck(0.41, 55, 62.5, '#F5D682');
      queueSkyDeck(0.26, 84, 89, '#8AD0EE');

      // 3. Three broad, full-bodied sweeping glass & golden-atrium wings
      // Angles chosen so front-left shows broad blue-silver facade, front-right sweeps down,
      // and back wing frames the sunlit golden atrium behind the central shaft
      const wingBaseAngles = [2.0, -0.094, -2.188];

      const getWingCrossSection = (baseAng: number, t: number) => {
        const elev = baseElev + 1.2 + t * (spireTopElev - (baseElev + 1.2));
        // Broad solid base tapering gracefully inward; upper spire merges cleanly into a solid needle
        const r = 0.88 * Math.pow(1 - t, 1.15) + 0.02;
        const ang = baseAng + t * 0.42; // subtle organic spiral twist toward apex
        const dr = 0.37 * Math.pow(1 - t, 0.92) + 0.015;
        const dt = 0.54 * Math.pow(1 - t, 0.95) + 0.018;

        const cr = Math.cos(ang);
        const sr = Math.sin(ang);
        const tx = -sr;
        const ty = cr;

        // Full streamlined airfoil/fin profile: R (right flank), O (outer crest), L (left flank), I (inner atrium)
        const rInner = Math.max(0.02, r - 0.82 * dr);
        const R = isoPt((r + 0.05 * dr) * cr - dt * tx, (r + 0.05 * dr) * sr - dt * ty, elev);
        const O = isoPt((r + 1.18 * dr) * cr, (r + 1.18 * dr) * sr, elev);
        const L = isoPt((r + 0.05 * dr) * cr + dt * tx, (r + 0.05 * dr) * sr + dt * ty, elev);
        const I = isoPt(rInner * cr, rInner * sr, elev);
        return { R, O, L, I, elev };
      };

      for (let w = 0; w < 3; w++) {
        const baseAng = wingBaseAngles[w];
        const rings = [];
        for (let i = 0; i <= segs; i++) {
          rings.push(getWingCrossSection(baseAng, i / segs));
        }

        for (let i = 0; i < segs; i++) {
          const tMid = (i + 0.5) / segs;
          const lo = rings[i];
          const hi = rings[i + 1];

          // Clockwise cross-section edges around the fin: R->O, O->L, L->I, I->R
          const quadDefs: Array<{
            b0: typeof lo.R;
            b1: typeof lo.R;
            t1: typeof hi.R;
            t0: typeof hi.R;
            isInner: boolean;
            isSpine?: boolean;
          }> = [
            { b0: lo.R, b1: lo.O, t1: hi.O, t0: hi.R, isInner: false, isSpine: true },
            { b0: lo.O, b1: lo.L, t1: hi.L, t0: hi.O, isInner: false },
            { b0: lo.L, b1: lo.I, t1: hi.I, t0: hi.L, isInner: true },
            { b0: lo.I, b1: lo.R, t1: hi.R, t0: hi.I, isInner: true },
          ];

          for (const q of quadDefs) {
            const cross =
              (q.b1.x - q.b0.x) * (q.t0.y - q.b0.y) - (q.b1.y - q.b0.y) * (q.t0.x - q.b0.x);
            if (cross <= 0) continue;

            // Directional light check relative to upper-left solar illumination
            const edgeDx = q.b1.x - q.b0.x;
            const edgeDy = q.b1.y - q.b0.y;
            const sunFacing = -edgeDy * 0.7 - edgeDx * 0.4;

            let fillCol: string;
            let ribCol: string;
            if (q.isInner) {
              // Warm golden-amber illuminated interior faces inside the spire cavity
              if (tMid < 0.58) {
                fillCol = sunFacing > 0 ? '#F2C35B' : '#C98F30';
                ribCol = 'rgba(255, 240, 185, 0.48)';
              } else {
                fillCol = sunFacing > 0 ? '#D4B66A' : '#8A7B56';
                ribCol = 'rgba(220, 235, 245, 0.38)';
              }
            } else {
              // Cool shimmering cyan-steel exterior glazing
              if (sunFacing > 1.5) {
                fillCol = tMid > 0.65 ? '#75B8DE' : '#5697BF';
                ribCol = 'rgba(218, 242, 255, 0.5)';
              } else if (sunFacing > -1.5) {
                fillCol = '#3A7499';
                ribCol = 'rgba(180, 224, 248, 0.38)';
              } else {
                fillCol = '#264E6B';
                ribCol = 'rgba(130, 185, 218, 0.3)';
              }
            }

            const avgDepth = (q.b0.depth + q.b1.depth + q.t1.depth + q.t0.depth) * 0.25;
            const b0 = q.b0;
            const b1 = q.b1;
            const t1 = q.t1;
            const t0 = q.t0;

            renderQueue.push({
              depth: avgDepth,
              draw: () => {
                drawLocalPoly([b0, b1, t1, t0], fillCol, outline || 'rgba(16, 26, 36, 0.42)', outline ? 1.1 : 0.65);

                // Dense horizontal floor-plate mullions & vertical architectural lattice ribs
                if (detailMode) {
                  const subFloors = 3;
                  ctx.strokeStyle = ribCol;
                  ctx.lineWidth = Math.max(0.55, 0.72 * z);
                  ctx.beginPath();
                  for (let sf = 1; sf <= subFloors; sf++) {
                    const f = sf / (subFloors + 1);
                    ctx.moveTo(b0.x + (t0.x - b0.x) * f, b0.y + (t0.y - b0.y) * f);
                    ctx.lineTo(b1.x + (t1.x - b1.x) * f, b1.y + (t1.y - b1.y) * f);
                  }
                  // Center vertical mullion rib for structural solidity
                  ctx.moveTo((b0.x + b1.x) * 0.5, (b0.y + b1.y) * 0.5);
                  ctx.lineTo((t0.x + t1.x) * 0.5, (t0.y + t1.y) * 0.5);
                  ctx.stroke();

                  // Subtle sunlit window shimmer dots on lower-mid glass facade
                  if (z >= 0.65 && tMid < 0.72) {
                    ctx.fillStyle = q.isInner
                      ? 'rgba(255, 245, 200, 0.55)'
                      : 'rgba(195, 238, 255, 0.4)';
                    const wx = (b0.x + b1.x + t0.x + t1.x) * 0.25;
                    const wy = (b0.y + b1.y + t0.y + t1.y) * 0.25;
                    ctx.fillRect(wx - 0.8 * z, wy - 0.6 * z, 1.6 * z, 1.2 * z);
                  }
                }
              },
            });
          }

          // Bright silver metallic crest rib along outer spine edge O(lo)->O(hi)
          const oLo = lo.O;
          const oHi = hi.O;
          renderQueue.push({
            depth: (oLo.depth + oHi.depth) * 0.5 + 0.02,
            draw: () => {
              ctx.strokeStyle = '#DCEBF7';
              ctx.lineWidth = Math.max(1.0, (1.6 - tMid * 0.9) * z);
              ctx.beginPath();
              ctx.moveTo(oLo.x, oLo.y);
              ctx.lineTo(oHi.x, oHi.y);
              ctx.stroke();
            },
          });
        }
      }

      // Draw all sorted architectural facets back-to-front
      renderQueue.sort((a, c) => a.depth - c.depth);
      for (const item of renderQueue) {
        item.draw();
      }

      // 4. Needle Spire Pinnacle & Vertical Beacon Lights
      const spireBase = isoPt(0, 0, spireTopElev - 2);
      const needleTip = isoPt(0, 0, needleTopElev);
      ctx.strokeStyle = '#263847';
      ctx.lineWidth = Math.max(1.6, 2.5 * z);
      ctx.beginPath();
      ctx.moveTo(spireBase.x, spireBase.y);
      ctx.lineTo(needleTip.x, needleTip.y);
      ctx.stroke();

      ctx.strokeStyle = '#E6F2FA';
      ctx.lineWidth = Math.max(0.8, 1.25 * z);
      ctx.beginPath();
      ctx.moveTo(spireBase.x, spireBase.y);
      ctx.lineTo(needleTip.x, needleTip.y);
      ctx.stroke();

      // Vertical stack of sky-beacon lights up the spire needle (just like the reference tower!)
      const pulse = animRunning ? 0.65 + 0.35 * Math.sin(timeSec * 2.8) : 0.85;
      for (let bIdx = 0; bIdx < 3; bIdx++) {
        const bElev = spireTopElev + 5 + bIdx * 6.5;
        const bPt = isoPt(0, 0, bElev);
        const rDot = (1.5 - bIdx * 0.25) * z;
        ctx.fillStyle = `rgba(180, 235, 255, ${0.45 * pulse})`;
        ctx.beginPath();
        ctx.arc(bPt.x, bPt.y, rDot * 2.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#F0FAFF';
        ctx.beginPath();
        ctx.arc(bPt.x, bPt.y, rDot, 0, Math.PI * 2);
        ctx.fill();
      }

      return needleTip.y - 6 * z;
    }

    default:
      return null;
  }
}

export function drawCivicUtilityPower(d: BuildingDesignContext): number | null {
  const {
    ctx,
    z,
    b,
    running,
    animRunning,
    showParticles,
    timeSec,
    outline,
    isoPt,
    drawLocalPoly,
    drawLocalBox,
    drawLocalGable,
    drawLocalPipe,
    drawLocalVentFan,
    drawLocalWallPanel,
    drawLocalCrate,
    drawPadBase,
    drawCylinderAt,
  } = d;

  switch (b.defId) {
    // ================= UTILITY & POWER (5) =================
    case 'water_treatment': {
      // 2x2 Water Treatment Facility: twin concrete clarifier basins with rotating skimmer bridges + pump house
      drawPadBase('#3D4D59', '#5E788C');
      const items: Array<{ depth: number; draw: () => number }> = [
        {
          depth: isoPt(-0.38, -0.38, 0).depth,
          draw: () => {
            // Filtration pump house in rear-left
            const h = drawLocalBox(-0.84, -0.84, 0.04, -0.1, 0, 15, '#6595AD', '#46687A', '#324B59', 'metal', outline);
            const gY = drawLocalGable(-0.86, -0.86, 0.06, -0.08, 15, 6, '#50778C', '#46687A', true);
            return Math.min(h.topY, gY);
          },
        },
        {
          depth: isoPt(0.42, -0.38, 0).depth,
          draw: () => {
            const p = drawCylinderAt(0.42, -0.38, 0, 11.5, 6.2, 8, '#6D7D8C', '#4D8BB8');
            // Rotating skimmer arm
            const ang = animRunning ? timeSec * 1.1 : 0.4;
            ctx.strokeStyle = '#E5E9EC';
            ctx.lineWidth = Math.max(1.2, 1.8 * z);
            ctx.beginPath();
            ctx.moveTo(p.x, p.y - 8 * z);
            ctx.lineTo(p.x + Math.cos(ang) * 10 * z, p.y - 8 * z + Math.sin(ang) * 5 * z);
            ctx.stroke();
            return p.y - 12 * z;
          },
        },
        {
          depth: isoPt(-0.26, 0.44, 0).depth,
          draw: () => {
            const p = drawCylinderAt(-0.26, 0.44, 0, 12, 6.5, 8, '#6D7D8C', '#5CA4D6');
            const ang = animRunning ? -timeSec * 1.1 + 1.2 : 1.0;
            ctx.strokeStyle = '#E5E9EC';
            ctx.lineWidth = Math.max(1.2, 1.8 * z);
            ctx.beginPath();
            ctx.moveTo(p.x, p.y - 8 * z);
            ctx.lineTo(p.x + Math.cos(ang) * 10.5 * z, p.y - 8 * z + Math.sin(ang) * 5.2 * z);
            ctx.stroke();
            return p.y - 12 * z;
          },
        },
      ];
      items.sort((a, c) => a.depth - c.depth);
      let topY = Infinity;
      for (const it of items) topY = Math.min(topY, it.draw());

      // Interconnecting transfer pipes
      drawLocalPipe(
        [
          [0.02, -0.45, 7],
          [0.42, -0.38, 7],
          [0.42, 0.42, 7],
          [-0.26, 0.44, 7],
        ],
        2.0,
        '#76C7E8',
        '#BFE8FA'
      );
      return topY - 4 * z;
    }

    case 'electrical_substation': {
      // 1x1 High-voltage substation: gravel yard, finned step-down transformer, 3 ceramic bushings & busbar gantry
      drawPadBase('#3D444C', '#636D78');
      const xfmr = drawLocalBox(-0.34, -0.34, 0.16, 0.16, 0, 11.5, '#738191', '#525C68', '#3B424B', 'metal', outline);

      // 3 ceramic high-voltage insulator columns sorted back-to-front
      const bushings = [-0.2, 0, 0.2]
        .map((off) => ({ off, depth: isoPt(off, -0.05, 11.5).depth }))
        .sort((a, c) => a.depth - c.depth);
      for (const bsh of bushings) {
        drawCylinderAt(bsh.off, -0.05, 11.5, 2.3, 1.3, 6.5, '#B87A3A', '#E5B756');
      }

      // Steel busbar gantry portal & auxiliary relay cabinet
      drawLocalBox(0.2, 0.12, 0.42, 0.38, 0, 8, '#5E6873', '#444C54', '#2F353B', 'metal');
      drawLocalPipe(
        [
          [-0.36, 0.34, 0],
          [-0.36, 0.34, 19],
          [0.36, 0.34, 19],
          [0.36, 0.34, 0],
        ],
        1.6,
        '#9BA6AF',
        '#DCE2E8'
      );

      // Live voltage status indicator
      const indPt = isoPt(0.3, 0.25, 8.5);
      ctx.fillStyle = running ? '#E5B756' : '#687580';
      ctx.beginPath();
      ctx.arc(indPt.x, indPt.y, 1.7 * z, 0, Math.PI * 2);
      ctx.fill();

      return xfmr.topY - 12 * z;
    }

    case 'hydroelectric_plant': {
      // 2x2 Hydroelectric Dam: stepped concrete dam wall + intake trash gates + turbine powerhouse + foaming spillway
      drawPadBase('#3B5366', '#618299');

      // Concrete gravity dam body across u axis
      const dam = drawLocalBox(-0.88, -0.62, 0.88, 0.08, 0, 22, '#9EA8B3', '#737D87', '#555E66', 'stone', outline);

      // Intake gatehouse piers on dam crest
      for (const uGate of [-0.55, 0, 0.55]) {
        drawLocalBox(uGate - 0.14, -0.52, uGate + 0.14, -0.04, 22, 5, '#788491', '#58626E', '#3E464F', 'metal');
      }

      // Lower riverfront turbine generator hall
      drawLocalBox(-0.8, 0.12, 0.8, 0.72, 0, 10, '#6B7D8C', '#4D5C69', '#38434D', 'metal');
      // Brass turbine generator domes on powerhouse deck
      const gA = drawCylinderAt(-0.36, 0.42, 10, 5.2, 2.8, 5.5, '#8F6A3B', running ? '#E5B756' : '#C49A57', 2);
      const gB = drawCylinderAt(0.36, 0.42, 10, 5.2, 2.8, 5.5, '#8F6A3B', running ? '#E5B756' : '#C49A57', 2);

      // Twin animated spillway water chutes cascading down front face
      for (const uChute of [-0.42, 0.42]) {
        const cTop0 = isoPt(uChute - 0.12, 0.08, 19);
        const cTop1 = isoPt(uChute + 0.12, 0.08, 19);
        const cBot1 = isoPt(uChute + 0.12, 0.2, 9);
        const cBot0 = isoPt(uChute - 0.12, 0.2, 9);
        drawLocalPoly([cTop0, cTop1, cBot1, cBot0], running ? '#8DD0EE' : '#5E93AD');
        if (showParticles) {
          const pulse = (timeSec * 2.5 + uChute) % 1;
          const foamY = cTop0.y + (cBot0.y - cTop0.y) * pulse;
          const foamX = cTop0.x + (cBot0.x - cTop0.x) * pulse;
          ctx.fillStyle = 'rgba(232, 248, 255, 0.75)';
          ctx.beginPath();
          ctx.ellipse(foamX + 2 * z, foamY, 4 * z, 1.8 * z, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      return Math.min(dam.topY, gA.y, gB.y) - 8 * z;
    }

    case 'advanced_power_plant': {
      // 3x2 Era 5 Turbine Power Station: long gas-turbine hall + HRSG heat recovery boilers + twin stacks + transformer yard
      drawPadBase('#343D47', '#556373');
      // Main insulated turbine hall
      const hall = drawLocalBox(-1.34, -0.82, 0.56, 0.36, 0, 17.5, '#697887', '#46515C', '#323B45', 'metal', outline);
      // Twin cylindrical turbine air-intake housings on roof
      drawLocalBox(-1.14, -0.62, -0.36, 0.12, 17.5, 5, '#8091A1', '#596775', '#404B57', 'metal');
      drawLocalVentFan(-0.92, -0.25, 22.8, 3.6, '#35414B', '#C49A57');
      drawLocalVentFan(-0.56, -0.25, 22.8, 3.6, '#35414B', '#C49A57');

      // HRSG exhaust stack drums & chimneys on back-right
      const stA = isoPt(0.18, -0.45, 17.5);
      const stB = isoPt(0.18, 0.1, 17.5);
      drawChimney(ctx, stA.x, stA.y, 4.4, 19, z, running, timeSec, b.x, '#4A545E');
      drawChimney(ctx, stB.x, stB.y, 4.4, 19, z, running, timeSec, b.y, '#4A545E');

      // Step-up HV transformer & radiator bank on right apron
      drawLocalBox(0.72, -0.68, 1.32, 0.42, 0, 12, '#738191', '#525C68', '#3B424B', 'metal');
      drawCylinderAt(1.02, -0.14, 12, 3.6, 2.0, 5, '#B87A3A', '#E5B756');

      // Fuel supply pipe manifold on front apron
      drawLocalPipe(
        [
          [-1.1, 0.62, 3.5],
          [0.45, 0.62, 3.5],
          [0.45, 0.36, 3.5],
        ],
        2.2,
        '#C49A57',
        '#E5C27D'
      );

      return Math.min(hall.topY, stA.y - 20 * z) - 6 * z;
    }

    case 'fusion_reactor': {
      // 3x3 Era 7 Fusion Reactor: 4 hyperbolic cooling towers, stepped slate-steel reactor hall,
      // terracotta-orange armored wings & blast-door bays, arched coolant pipes, and central glowing cyan plasma core
      drawPadBase('#2E343D', '#586472');

      const drawCoolingTower = (lu: number, lv: number, baseElev: number): number => {
        const ctr = isoPt(lu, lv, baseElev);
        const botRx = 8.6 * z;
        const botRy = 4.6 * z;
        const waistRx = 6.2 * z;
        const waistRy = 3.3 * z;
        const topRx = 7.4 * z;
        const topRy = 4.0 * z;
        const h = 23 * z;
        const waistY = ctr.y - h * 0.62;
        const topY = ctr.y - h;

        // Tapered hyperbolic concrete body
        const grad = ctx.createLinearGradient(ctr.x - botRx, ctr.y, ctr.x + botRx, ctr.y);
        grad.addColorStop(0, '#8C7E6E');
        grad.addColorStop(0.35, '#B5A694');
        grad.addColorStop(1, '#6E6254');

        ctx.fillStyle = grad;
        ctx.strokeStyle = '#1B2026';
        ctx.lineWidth = Math.max(1.0, 1.3 * z);
        ctx.beginPath();
        ctx.ellipse(ctr.x, ctr.y, botRx, botRy, 0, 0, Math.PI);
        ctx.quadraticCurveTo(ctr.x - waistRx, waistY, ctr.x - topRx, topY);
        ctx.lineTo(ctr.x + topRx, topY);
        ctx.quadraticCurveTo(ctr.x + waistRx, waistY, ctr.x + botRx, ctr.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Top concrete rim & shadowed hollow throat
        ctx.fillStyle = '#A89988';
        ctx.beginPath();
        ctx.ellipse(ctr.x, topY, topRx, topRy, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#2B2622';
        ctx.beginPath();
        ctx.ellipse(ctr.x, topY + 0.6 * z, topRx * 0.72, topRy * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();

        if (d.showParticles) {
          const puff = (timeSec * 0.7 + Math.abs(lu + lv)) % 1;
          ctx.fillStyle = `rgba(220, 240, 250, ${0.35 * (1 - puff)})`;
          ctx.beginPath();
          ctx.arc(ctr.x + puff * 4 * z, topY - (3 + puff * 11) * z, (3.2 + puff * 4) * z, 0, Math.PI * 2);
          ctx.fill();
        }
        return topY - 4 * z;
      };

      // 4 Hyperbolic Cooling Towers positioned behind/flanking the reactor (depth-sorted)
      const towerDefs: Array<[number, number]> = [
        [-0.98, 0.14],
        [-0.98, -0.50],
        [-0.86, -0.98],
        [0.14, -0.96],
      ];
      const centralDepth = isoPt(0, 0, 0).depth;
      const sortedTowers = towerDefs
        .map(([lu, lv]) => ({ lu, lv, depth: isoPt(lu, lv, 4).depth }))
        .sort((a, c) => a.depth - c.depth);

      // 4 Terracotta-capped side wing bays around the central stepped steel hall
      const wings = [
        {
          id: 'left',
          depth: isoPt(-0.98, 0.22, 0).depth,
          draw: () => {
            drawLocalBox(-1.28, -0.48, -0.74, 0.88, 0, 11.5, '#68798A', '#4D5C6B', '#384450', 'metal', outline);
            drawLocalBox(-1.30, -0.50, -0.72, 0.90, 11.5, 2.8, '#E08A52', '#BA6836', '#8C4B24', 'metal');
            drawLocalWallPanel(-1.12, 0.885, -0.84, 0.885, 1.0, 7.2, '#283038', '#15191E');
            drawLocalWallPanel(-1.285, -0.20, -1.285, 0.45, 5.5, 8.2, running ? '#6EE2FF' : '#3C5463', '#1E242B');
          },
        },
        {
          id: 'frontLeft',
          depth: isoPt(-0.24, 0.96, 0).depth,
          draw: () => {
            drawLocalBox(-0.68, 0.68, 0.18, 1.26, 0, 11.0, '#68798A', '#4D5C6B', '#384450', 'metal', outline);
            drawLocalBox(-0.70, 0.66, 0.20, 1.28, 11.0, 2.6, '#E08A52', '#BA6836', '#8C4B24', 'metal');
            drawLocalWallPanel(-0.56, 1.265, -0.20, 1.265, 0.2, 6.8, '#1B2026', '#46525E');
            drawLocalWallPanel(-0.10, 1.265, 0.10, 1.265, 5.2, 7.8, running ? '#6EE2FF' : '#3C5463', '#1E242B');
          },
        },
        {
          id: 'frontRight',
          depth: isoPt(0.68, 0.84, 0).depth,
          draw: () => {
            drawLocalBox(0.24, 0.56, 1.16, 1.18, 0, 11.5, '#68798A', '#4D5C6B', '#384450', 'metal', outline);
            drawLocalBox(0.22, 0.54, 1.18, 1.20, 11.5, 2.8, '#E08A52', '#BA6836', '#8C4B24', 'metal');
            // Ribbed blast shutter doors
            drawLocalWallPanel(0.42, 1.185, 0.94, 1.185, 0.5, 7.6, '#2D353E', '#181C22');
            drawLocalWallPanel(1.165, 0.68, 1.165, 1.04, 0.5, 7.6, '#283038', '#181C22');
            // Overhead curved silver pipes over wing roof
            for (const pu of [0.46, 0.72, 0.96]) {
              drawLocalPipe(
                [
                  [pu, 0.56, 16.5],
                  [pu, 0.82, 16.5],
                  [pu, 0.92, 14.2],
                ],
                2.0,
                '#99A6B2',
                '#D5DFE8'
              );
            }
          },
        },
        {
          id: 'right',
          depth: isoPt(0.98, -0.02, 0).depth,
          draw: () => {
            drawLocalBox(0.70, -0.56, 1.28, 0.54, 0, 12.0, '#68798A', '#4D5C6B', '#384450', 'metal', outline);
            drawLocalBox(0.68, -0.58, 1.30, 0.56, 12.0, 2.8, '#E08A52', '#BA6836', '#8C4B24', 'metal');
            drawLocalPipe(
              [
                [1.10, -0.20, 14.8],
                [1.32, -0.20, 14.8],
                [1.32, -0.20, 1.5],
              ],
              2.2,
              '#99A6B2',
              '#D5DFE8'
            );
          },
        },
      ];

      let minTopY = Infinity;
      for (const tw of sortedTowers.filter((t) => t.depth < centralDepth)) {
        minTopY = Math.min(minTopY, drawCoolingTower(tw.lu, tw.lv, 4));
      }
      for (const w of wings.filter((wg) => wg.depth < centralDepth).sort((a, c) => a.depth - c.depth)) {
        w.draw();
      }

      // Main stepped central steel reactor hall
      const deck = drawLocalBox(-0.82, -0.82, 0.82, 0.82, 0, 16.5, '#728496', '#506070', '#394552', 'metal', outline);
      minTopY = Math.min(minTopY, deck.topY);

      for (const tw of sortedTowers.filter((t) => t.depth >= centralDepth)) {
        minTopY = Math.min(minTopY, drawCoolingTower(tw.lu, tw.lv, 4));
      }
      for (const w of wings.filter((wg) => wg.depth >= centralDepth).sort((a, c) => a.depth - c.depth)) {
        w.draw();
      }

      // Armored central collar pedestal on top of main reactor hall
      drawCylinderAt(0, 0, 16.5, 16, 8.6, 4.0, '#465462', '#6B7D8F');

      // 6 Terracotta-orange magnetic clamp buttresses around the central glowing plasma core
      const ribAngles = [0, 1, 2, 3, 4, 5].map((k) => {
        const a = (k / 6) * Math.PI * 2 + 0.25;
        const lu = Math.cos(a) * 0.44;
        const lv = Math.sin(a) * 0.44;
        return { lu, lv, depth: isoPt(lu, lv, 20).depth };
      });
      const drawCoreRib = (lu: number, lv: number) => {
        drawLocalBox(lu - 0.09, lv - 0.09, lu + 0.09, lv + 0.09, 19.5, 14.5, '#F0A46B', '#D9844E', '#9C5229', 'metal', outline);
      };

      for (const rb of ribAngles.filter((r) => r.depth < centralDepth).sort((a, c) => a.depth - c.depth)) {
        drawCoreRib(rb.lu, rb.lv);
      }

      // Glowing Cyan Plasma Core Vessel
      const coreCol = running ? '#26D7FF' : '#3E5B6B';
      const coreTop = running ? '#B5FCFF' : '#5E8499';
      const dome = drawCylinderAt(0, 0, 20.0, 12.2, 6.6, 15.5, coreCol, coreTop, 0);
      if (running) {
        const coreCenter = isoPt(0, 0, 28);
        const pulse = d.showParticles ? 0.55 + Math.sin(timeSec * 4.5) * 0.2 : 0.4;
        ctx.fillStyle = `rgba(110, 245, 255, ${pulse * 0.42})`;
        ctx.beginPath();
        ctx.ellipse(coreCenter.x, coreCenter.y, 13.5 * z, 9.5 * z, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const rb of ribAngles.filter((r) => r.depth >= centralDepth).sort((a, c) => a.depth - c.depth)) {
        drawCoreRib(rb.lu, rb.lv);
      }

      // Top terracotta-orange containment crown ring & arched silver coolant pipes
      drawCylinderAt(0, 0, 35.2, 13.4, 7.2, 2.8, '#BA6836', '#E08A52', 0);
      drawCylinderAt(0, 0, 38.0, 9.0, 4.8, 0.8, coreTop, coreTop, 0);

      for (const [pu, pv] of [
        [-0.78, -0.18],
        [-0.18, -0.78],
        [0.78, 0.18],
        [0.18, 0.78],
      ]) {
        drawLocalPipe(
          [
            [pu, pv, 16.5],
            [pu * 0.85, pv * 0.85, 34.5],
            [pu * 0.42, pv * 0.42, 34.5],
          ],
          2.1,
          '#99A6B2',
          '#D9E4ED'
        );
      }

      return Math.min(minTopY, dome.y - 22 * z) - 6 * z;
    }

    // ================= CIVIC BUILDINGS (4) =================
    case 'hospital': {
      // 2x2 City Hospital: dual limestone wings, red cross emblem, ambulance bay canopy, rooftop HVAC
      drawPadBase('#4E565E', '#74808C');
      const main = drawLocalBox(-0.84, -0.84, 0.84, 0.34, 0, 19, '#D8D3C9', '#C7C2B8', '#A39E94', 'stone', outline);
      const wing = drawLocalBox(-0.84, 0.34, 0.14, 0.82, 0, 15, '#D8D3C9', '#B8B3A8', '#969187', 'stone');

      // Terracotta medical trim parapet
      drawLocalBox(-0.86, -0.86, 0.86, 0.36, 19, 2.5, '#A64642', '#823431', '#612523', 'brick');

      // Ambulance bay canopy on front-right apron
      const amb0 = isoPt(0.16, 0.34, 9);
      const amb1 = isoPt(0.82, 0.34, 9);
      const amb2 = isoPt(0.82, 0.78, 7.5);
      const amb3 = isoPt(0.16, 0.78, 7.5);
      drawLocalPoly([amb0, amb1, amb2, amb3], '#C46F65', '#1D252D', 0.8);

      // Rooftop red cross helipad & HVAC chiller
      const crossCtr = isoPt(-0.12, -0.25, 22);
      ctx.fillStyle = '#C94A4A';
      ctx.fillRect(crossCtr.x - 1.7 * z, crossCtr.y - 5.2 * z, 3.4 * z, 10.4 * z);
      ctx.fillRect(crossCtr.x - 5.2 * z, crossCtr.y - 1.7 * z, 10.4 * z, 3.4 * z);

      drawLocalVentFan(0.54, -0.25, 21.8, 3.2, '#35414B', '#9BA6AF');
      drawLocalWallPanel(-0.64, 0.825, -0.06, 0.825, 5, 11, '#F7D278', '#3A3E42');
      drawLocalWallPanel(0.24, 0.345, 0.68, 0.345, 11, 16, '#F7D278', '#3A3E42');

      return Math.min(main.topY, wing.topY) - 8 * z;
    }

    case 'fire_station': {
      // 2x2 Fire Station: brick apparatus hall, dual red engine bay doors, tall hose-drying bell tower, paved apron
      drawPadBase('#524A46', '#7A6F69');
      // Paved front apron
      drawLocalBox(-0.86, 0.24, 0.86, 0.86, 0, 1.8, '#6B727A', '#51575E', '#3B4046', 'stone');

      // Apparatus hall & tall hose tower sorted back-to-front
      const hall = drawLocalBox(-0.82, -0.82, 0.28, 0.36, 0, 16.5, '#B85249', '#8F3F38', '#6B2D28', 'brick', outline);
      const roofY = drawLocalGable(-0.84, -0.84, 0.3, 0.38, 16.5, 6.5, '#9C463E', '#8F3F38', true);

      // Hose drying tower on right
      const tower = drawLocalBox(0.28, -0.82, 0.84, -0.22, 0, 29, '#B85249', '#8F3F38', '#6B2D28', 'brick', outline);
      const towerRoof = drawLocalGable(0.26, -0.84, 0.86, -0.2, 29, 6, '#56626E', '#8F3F38', true);

      // Dual bright crimson engine bay doors
      drawLocalWallPanel(-0.68, 0.365, -0.32, 0.365, 1.8, 11.5, '#C44D43', '#1D252D');
      drawLocalWallPanel(-0.2, 0.365, 0.16, 0.365, 1.8, 11.5, '#C44D43', '#1D252D');

      // Amber station beacon on tower
      const bPt = isoPt(0.56, -0.52, 35.5);
      ctx.fillStyle = running ? '#E5B756' : '#C49A57';
      ctx.beginPath();
      ctx.arc(bPt.x, bPt.y, 2.1 * z, 0, Math.PI * 2);
      ctx.fill();

      return Math.min(hall.topY, roofY, tower.topY, towerRoof) - 6 * z;
    }

    case 'administration_building': {
      // 2x2 Town Administration: neoclassical stone hall, front colonnade portico, clock tower cupola & plaza
      drawPadBase('#4D5259', '#737B85');
      drawLocalBox(-0.88, -0.88, 0.88, 0.88, 0, 2.5, '#8A8377', '#6E685E', '#524D45', 'stone');
      const hall = drawLocalBox(-0.8, -0.74, 0.8, 0.42, 2.5, 18, '#566475', '#73685A', '#574E43', 'stone', outline);
      const roofY = drawLocalGable(-0.82, -0.76, 0.82, 0.44, 20.5, 7, '#4B5869', '#73685A', true);

      // Front columned entrance portico
      drawLocalBox(-0.46, 0.42, 0.46, 0.72, 2.5, 11, '#A39887', '#8A8071', '#696155', 'stone');
      for (const uCol of [-0.36, -0.12, 0.12, 0.36]) {
        drawLocalPipe(
          [
            [uCol, 0.68, 2.5],
            [uCol, 0.68, 13.5],
          ],
          1.8,
          '#D8D2C5'
        );
      }

      // Central civic clock tower cupola & brass spire
      const cupola = drawLocalBox(-0.24, -0.38, 0.24, 0.1, 25, 10, '#C49A57', '#73685A', '#574E43', 'stone');
      const dome = drawCylinderAt(0, -0.14, 35, 6.2, 3.4, 5, '#C49A57', '#E5C27D', 5);
      // Warm civic windows
      drawLocalWallPanel(-0.68, 0.425, -0.5, 0.425, 7, 13, '#F7D278', '#2C2822');
      drawLocalWallPanel(0.5, 0.425, 0.68, 0.425, 7, 13, '#F7D278', '#2C2822');

      return Math.min(hall.topY, roofY, cupola.topY, dome.y - 10 * z) - 6 * z;
    }

    case 'maintenance_facility': {
      // 2x2 Maintenance Workshop: steel service bay + yellow jib crane + compressed air tank + parts racks
      drawPadBase('#474945', '#6B6D67');
      drawLocalBox(-0.86, -0.86, 0.86, 0.86, 0, 2, '#62666B', '#4A4D52', '#35373B', 'stone');
      const bay = drawLocalBox(-0.82, -0.82, 0.24, 0.42, 2, 16, '#827E72', '#5C5B54', '#42423D', 'metal', outline);
      const roofY = drawLocalGable(-0.84, -0.84, 0.26, 0.44, 18, 6.5, '#6B685E', '#5C5B54', true);

      // Service bay shutter door & skylight strip
      drawLocalWallPanel(-0.56, 0.425, 0.04, 0.425, 2, 12.5, '#252D36', '#101419');

      // Right-hand outdoor maintenance apron: compressed air tank + parts rack + jib crane
      const tank = drawCylinderAt(0.56, -0.45, 2, 5.2, 2.8, 13, '#587891', '#85A3B8', 2);
      drawLocalCrate(0.56, 0.52, 2, 0.28, 4.5, '#C49A57');

      // Articulated amber service jib crane on front-right
      const jBase = isoPt(0.54, 0.08, 2);
      const swing = animRunning ? Math.sin(timeSec * 2.2) * 5 * z : 2 * z;
      ctx.strokeStyle = '#C49A57';
      ctx.lineWidth = Math.max(2.0, 2.8 * z);
      ctx.beginPath();
      ctx.moveTo(jBase.x, jBase.y);
      ctx.lineTo(jBase.x, jBase.y - 17 * z);
      ctx.lineTo(jBase.x + swing + 6 * z, jBase.y - 16 * z);
      ctx.stroke();

      return Math.min(bay.topY, roofY, tank.y - 15 * z) - 6 * z;
    }

    case 'train_station': {
      // 5x2 Industrial Freight & Passenger Rail Station:
      // 5-tile rail corridor along front half (lv in [0.12, 0.92]), raised stone platform along back half,
      // grand brick station house, long covered canopy with STATION sign, overhead freight gantry crane,
      // dynamic loading dock cargo, water tower, benches, clock, and semaphore signal.
      drawPadBase('#4C4640', '#786B5D');

      const totalStored = Object.values(b.storageInventory || {}).reduce((acc, v) => acc + (v || 0), 0);
      const storageCap = b.storageLimit || d.def.storageCapacity || 240;
      const fillRatio = storageCap > 0 ? Math.min(1, totalStored / storageCap) : 0;

      // Raised stone freight & passenger platform on back half (lu in [-2.40, 2.40], lv in [-0.90, 0.10])
      drawLocalBox(-2.40, -0.90, 2.40, 0.10, 0, 3.4, '#857C70', '#696157', '#4D473F', 'stone');

      // Yellow safety line along full 5-tile platform track edge
      const sl0 = isoPt(-2.35, 0.04, 3.6);
      const sl1 = isoPt(2.35, 0.04, 3.6);
      ctx.strokeStyle = '#E5B756';
      ctx.lineWidth = Math.max(1.3, 1.8 * z);
      ctx.beginPath();
      ctx.moveTo(sl0.x, sl0.y);
      ctx.lineTo(sl1.x, sl1.y);
      ctx.stroke();

      // Gravel ballast + steel rails + wooden sleepers centered on corridor tile line (lv = 0.5814) across full 5-tile edge [-2.907, 2.907]
      const b0 = isoPt(-2.907, 0.203, 0.4);
      const b1 = isoPt(2.907, 0.203, 0.4);
      const b2 = isoPt(2.907, 0.959, 0.4);
      const b3 = isoPt(-2.907, 0.959, 0.4);
      drawLocalPoly([b0, b1, b2, b3], '#3C352E');

      ctx.strokeStyle = '#2B1F16';
      ctx.lineWidth = Math.max(1.4, 2.0 * z);
      for (let luS = -2.78; luS <= 2.79; luS += 0.26) {
        const sA = isoPt(luS, 0.302, 0.6);
        const sB = isoPt(luS, 0.860, 0.6);
        ctx.beginPath();
        ctx.moveTo(sA.x, sA.y);
        ctx.lineTo(sB.x, sB.y);
        ctx.stroke();
      }
      for (const vRail of [0.431, 0.731]) {
        const rA = isoPt(-2.907, vRail, 0.9);
        const rB = isoPt(2.907, vRail, 0.9);
        ctx.strokeStyle = '#6E7882';
        ctx.lineWidth = Math.max(2.0, 2.6 * z);
        ctx.beginPath();
        ctx.moveTo(rA.x, rA.y + 0.4 * z);
        ctx.lineTo(rB.x, rB.y + 0.4 * z);
        ctx.stroke();

        ctx.strokeStyle = '#C8D0D8';
        ctx.lineWidth = Math.max(1.3, 1.8 * z);
        ctx.beginPath();
        ctx.moveTo(rA.x, rA.y);
        ctx.lineTo(rB.x, rB.y);
        ctx.stroke();
      }

      // Grand Brick Station House (left-center, lu in [-2.18, -0.32], lv in [-0.86, -0.06])
      const depot = drawLocalBox(-2.18, -0.86, -0.32, -0.06, 3.4, 16.5, '#8F624D', '#69493A', '#4F362B', 'brick', outline);
      const roofY = drawLocalGable(-2.22, -0.90, -0.28, -0.02, 19.9, 7.6, '#7A4F3D', '#5E3D2E', true);

      // Roof cornice trim & warm lit windows on platform facade
      drawLocalWallPanel(-2.08, -0.055, -0.42, -0.055, 17.8, 19.8, '#3E2C22', '#261B15');
      for (const [wu0, wu1] of [
        [-1.98, -1.62],
        [-1.44, -1.08],
        [-0.90, -0.54],
      ] as const) {
        drawLocalWallPanel(wu0, -0.055, wu1, -0.055, 7.6, 13.8, '#E8C97A', '#2C221C');
      }

      // Brick chimney on station house
      const chimPt = isoPt(-1.90, -0.66, 24.0);
      drawChimney(ctx, chimPt.x, chimPt.y, 4.2, 9.5, z, running, timeSec, b.x + b.y, '#5C3A2E');

      // Long Platform Canopy Awning over waiting area (lu in [-2.22, 0.32])
      const c0 = isoPt(-2.22, -0.06, 12.8);
      const c1 = isoPt(0.32, -0.06, 12.8);
      const c2 = isoPt(0.32, 0.16, 11.0);
      const c3 = isoPt(-2.22, 0.16, 11.0);
      drawLocalPoly([c0, c1, c2, c3], '#46525E', '#1D252D', 0.8);

      // "STATION" signboard mounted along canopy fascia
      const sb0 = isoPt(-1.85, 0.13, 12.4);
      const sb1 = isoPt(-0.65, 0.13, 12.4);
      const sbMidX = (sb0.x + sb1.x) * 0.5;
      const sbMidY = (sb0.y + sb1.y) * 0.5;
      const sbAngle = Math.atan2(sb1.y - sb0.y, sb1.x - sb0.x);
      if (z >= 0.42) {
        ctx.save();
        ctx.translate(sbMidX, sbMidY - 2.6 * z);
        const drawAngle = Math.cos(sbAngle) < 0 ? sbAngle + Math.PI : sbAngle;
        ctx.rotate(drawAngle);
        const bw = Math.max(26 * z, Math.hypot(sb1.x - sb0.x, sb1.y - sb0.y) * 0.72);
        const bh = 6.2 * z;
        ctx.fillStyle = '#171D24';
        ctx.fillRect(-bw * 0.5, -bh * 0.5, bw, bh);
        ctx.strokeStyle = '#C49A57';
        ctx.lineWidth = Math.max(0.7, 0.9 * z);
        ctx.strokeRect(-bw * 0.5, -bh * 0.5, bw, bh);
        ctx.fillStyle = '#E5E9EC';
        ctx.font = `700 ${Math.max(4, Math.round(4.4 * z))}px "IBM Plex Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('STATION', 0, 0.3 * z);
        ctx.restore();
      }

      // Platform benches + station clock post
      drawLocalBox(-1.45, -0.02, -1.00, 0.06, 3.4, 2.2, '#7D583C', '#5C3F2A', '#422C1D', 'wood');
      drawLocalBox(-0.30, -0.02, 0.12, 0.06, 3.4, 2.2, '#7D583C', '#5C3F2A', '#422C1D', 'wood');
      drawLocalPipe(
        [
          [-0.22, -0.02, 3.4],
          [-0.22, -0.02, 13.8],
        ],
        1.1,
        '#2A323B'
      );
      const clkFace = isoPt(-0.22, -0.02, 14.8);
      ctx.fillStyle = '#E5E9EC';
      ctx.beginPath();
      ctx.arc(clkFace.x, clkFace.y, 2.5 * z, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#242E38';
      ctx.lineWidth = Math.max(0.8, 1.0 * z);
      ctx.stroke();
      ctx.strokeStyle = '#101419';
      ctx.lineWidth = Math.max(0.7, 0.9 * z);
      ctx.beginPath();
      ctx.moveTo(clkFace.x, clkFace.y);
      ctx.lineTo(clkFace.x, clkFace.y - 1.5 * z);
      ctx.moveTo(clkFace.x, clkFace.y);
      ctx.lineTo(clkFace.x + 1.2 * z, clkFace.y + 0.4 * z);
      ctx.stroke();

      // Right-side Industrial Loading Dock / Storage Bay (lu in [0.18, 1.56], dynamic crates & barrels reflecting fillRatio)
      drawLocalBox(0.18, -0.82, 1.56, 0.02, 3.4, 1.8, '#6B5540', '#544232', '#3D3024', 'wood');
      drawLocalBox(0.22, -0.80, 1.52, -0.48, 5.2, 6.8, '#594738', '#4A3B2E', '#362B22', 'wood');

      if (fillRatio > 0.01) {
        drawLocalCrate(0.38, -0.30, 5.2, 0.18, 3.8, '#C49A57');
        drawLocalCrate(0.64, -0.28, 5.2, 0.18, 3.6, '#A97E43');
        drawCylinderAt(0.42, -0.06, 5.2, 2.6, 1.4, 4.4, '#4C6478', '#738CA1');
        drawLocalCrate(1.06, -0.28, 5.2, 0.18, 3.8, '#B8894B');
      }
      if (fillRatio >= 0.55) {
        drawLocalCrate(0.84, -0.08, 5.2, 0.18, 3.8, '#B8894B');
        drawCylinderAt(1.32, -0.18, 5.2, 2.4, 1.3, 4.2, '#8F4D3D', '#B36B58');
        drawLocalCrate(1.28, -0.36, 5.2, 0.18, 3.6, '#C49A57');
      }
      if (fillRatio >= 0.85) {
        drawLocalCrate(0.40, -0.30, 9.0, 0.15, 3.2, '#D1A864');
        drawLocalCrate(1.06, -0.28, 9.0, 0.15, 3.2, '#C49A57');
        drawLocalCrate(1.28, -0.36, 8.8, 0.15, 3.2, '#A97E43');
      }

      // Industrial Overhead Loading Gantry Crane over freight dock (lu in [0.44, 1.40])
      drawLocalPipe(
        [
          [0.44, -0.08, 5.2],
          [0.44, -0.08, 19.0],
          [1.40, -0.08, 19.0],
          [1.40, -0.08, 5.2],
        ],
        1.5,
        '#35414B',
        '#697785'
      );
      // Gantry trolley & hoist cable
      drawLocalBox(0.84, -0.16, 1.00, 0.00, 18.2, 2.2, '#C49A57', '#9A743B', '#73562B');
      drawLocalPipe(
        [
          [0.92, -0.08, 18.2],
          [0.92, -0.08, 12.0],
        ],
        0.9,
        '#1D232A'
      );

      // Far-right Locomotive Water Tower (lu = 1.98, lv = -0.46)
      drawLocalBox(1.74, -0.70, 2.22, -0.22, 3.4, 6.2, '#594738', '#47392D', '#332920', 'wood');
      const wtTop = drawCylinderAt(1.98, -0.46, 9.6, 8.5, 4.6, 10.5, '#4A5E70', '#6F889E', 4.5);
      // Water spout arm toward track
      drawLocalPipe(
        [
          [1.98, -0.22, 13.0],
          [1.98, 0.22, 11.5],
        ],
        1.2,
        '#2C353E'
      );

      // Status Semaphore Signal Post at platform end: green = train at station, yellow = train in tunnel/en route, red = storage full
      const sigStatus = d.stationSignalStatus || (fillRatio >= 0.99 ? 'red' : 'idle');
      const sigColor =
        sigStatus === 'red'
          ? '#C46F65'
          : sigStatus === 'green'
          ? '#86B88A'
          : sigStatus === 'yellow'
          ? '#E5B756'
          : '#687580';

      drawLocalPipe(
        [
          [2.30, 0.04, 3.4],
          [2.30, 0.04, 18.0],
        ],
        1.5,
        '#35414B'
      );
      const flagBase = isoPt(2.30, 0.04, 16.5);
      ctx.fillStyle = sigColor;
      ctx.beginPath();
      ctx.moveTo(flagBase.x, flagBase.y - 2.2 * z);
      ctx.lineTo(flagBase.x + 7.5 * z, flagBase.y - 0.8 * z);
      ctx.lineTo(flagBase.x + 7.5 * z, flagBase.y + 1.8 * z);
      ctx.lineTo(flagBase.x, flagBase.y + 1.2 * z);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#171D24';
      ctx.lineWidth = Math.max(0.7, 0.9 * z);
      ctx.stroke();

      const sigPt = isoPt(2.30, 0.04, 18.7);
      ctx.fillStyle = '#171D24';
      ctx.beginPath();
      ctx.arc(sigPt.x, sigPt.y, 2.6 * z, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = sigColor;
      ctx.beginPath();
      ctx.arc(sigPt.x, sigPt.y, 1.9 * z, 0, Math.PI * 2);
      ctx.fill();

      return Math.min(depot.topY, roofY, chimPt.y - 12 * z, wtTop.y - 6 * z) - 6 * z;
    }

    case 'sales_tunnel': {
      // 3x4 Underground Sales Tunnel: landscaped rock/earth hillside, grand ashlar masonry portal,
      // rails running straight down the middle corridor (lu in [-0.46, 0.46]), retaining wing walls,
      // trackside control cabin, semaphore signal, yard crates, and DEPOT signboard.
      drawPadBase('#3B3630', '#63594D');

      // 1. Central gravel ballast bed & wooden sleepers along the middle rail corridor (lv in [-0.15, 2.326])
      const bal0 = isoPt(-0.378, -0.15, 0.4);
      const bal1 = isoPt(0.378, -0.15, 0.4);
      const bal2 = isoPt(0.378, 2.326, 0.4);
      const bal3 = isoPt(-0.378, 2.326, 0.4);
      drawLocalPoly([bal0, bal1, bal2, bal3], '#3C352E');

      // Wooden railway sleepers (ties)
      ctx.strokeStyle = '#2B1F16';
      ctx.lineWidth = Math.max(1.4, 2.0 * z);
      for (let lv = -0.02; lv <= 2.22; lv += 0.25) {
        const sA = isoPt(-0.279, lv, 0.6);
        const sB = isoPt(0.279, lv, 0.6);
        ctx.beginPath();
        ctx.moveTo(sA.x, sA.y);
        ctx.lineTo(sB.x, sB.y);
        ctx.stroke();
      }

      // Twin steel rails centered in the middle column (lu = -0.15, +0.15)
      for (const uRail of [-0.15, 0.15]) {
        const rA = isoPt(uRail, -0.12, 0.9);
        const rB = isoPt(uRail, 2.326, 0.9);
        ctx.strokeStyle = '#6E7882';
        ctx.lineWidth = Math.max(2.0, 2.6 * z);
        ctx.beginPath();
        ctx.moveTo(rA.x, rA.y + 0.4 * z);
        ctx.lineTo(rB.x, rB.y + 0.4 * z);
        ctx.stroke();

        ctx.strokeStyle = '#C8D0D8';
        ctx.lineWidth = Math.max(1.3, 1.8 * z);
        ctx.beginPath();
        ctx.moveTo(rA.x, rA.y);
        ctx.lineTo(rB.x, rB.y);
        ctx.stroke();
      }

      // 2. Stepped retaining curbs along the middle approach track
      drawLocalBox(-0.62, 0.12, -0.48, 1.55, 0, 4.2, '#78828E', '#5A626B', '#42484F', 'stone');
      drawLocalBox(0.48, 0.12, 0.62, 1.55, 0, 4.2, '#78828E', '#5A626B', '#42484F', 'stone');

      // 3. Back hillside rock & grassy earth embankment (lv in [-1.92, -0.16])
      const hillBase = drawLocalBox(-1.42, -1.90, 1.42, -0.18, 0, 14.5, '#4A6140', '#4A5057', '#353A40', 'stone', outline);
      const hillMid = drawLocalBox(-1.26, -1.78, 1.26, -0.34, 14.5, 8.5, '#57734B', '#4B5E42', '#3B4A34');
      const hillPeak = drawLocalBox(-0.90, -1.58, 0.90, -0.58, 23.0, 5.5, '#648256', '#536948', '#415239');

      // 4. Flanking stone retaining wing walls
      drawLocalBox(-1.36, -0.18, -0.66, 0.72, 0, 9.5, '#6D7680', '#545C64', '#3E444B', 'stone');
      drawLocalBox(0.66, -0.18, 1.36, 0.72, 0, 9.5, '#6D7680', '#545C64', '#3E444B', 'stone');

      // 5. Grand ashlar masonry tunnel portal + cornice parapet (at lv in [-0.26, 0.08])
      const portal = drawLocalBox(-0.70, -0.26, 0.70, 0.08, 0, 24.5, '#69727D', '#545C66', '#3E444C', 'stone', outline);
      const cornice = drawLocalBox(-0.76, -0.30, 0.76, 0.12, 24.5, 3.6, '#848F9C', '#666F7A', '#4B525B', 'stone');

      // 6. Isometric arched tunnel mouth opening on the front face (visible when +lv faces camera: dispDir 0 or 3)
      if (d.dispDir === 0 || d.dispDir === 3) {
        const archPts: Array<{ x: number; y: number }> = [];
        archPts.push(isoPt(-0.36, 0.085, 0.4));
        archPts.push(isoPt(-0.36, 0.085, 10.5));
        const archSteps = 10;
        for (let i = 0; i <= archSteps; i++) {
          const ang = Math.PI - (i / archSteps) * Math.PI;
          const u = Math.cos(ang) * 0.36;
          const elev = 10.5 + Math.sin(ang) * 7.2;
          archPts.push(isoPt(u, 0.085, elev));
        }
        archPts.push(isoPt(0.36, 0.085, 0.4));
        drawLocalPoly(archPts, '#07090D');

        // Radial stone voussoir arch ring around the tunnel mouth
        ctx.strokeStyle = '#97A3B0';
        ctx.lineWidth = Math.max(1.8, 2.5 * z);
        ctx.beginPath();
        for (let i = 0; i <= archSteps; i++) {
          const ang = Math.PI - (i / archSteps) * Math.PI;
          const p = isoPt(Math.cos(ang) * 0.40, 0.09, 10.5 + Math.sin(ang) * 7.8);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();

        // Brass/Gold Keystone at arch apex
        const ks0 = isoPt(-0.08, 0.095, 19.6);
        const ks1 = isoPt(0.08, 0.095, 19.6);
        const ks2 = isoPt(0.055, 0.095, 17.0);
        const ks3 = isoPt(-0.055, 0.095, 17.0);
        drawLocalPoly([ks0, ks1, ks2, ks3], '#D4A456', '#222831', 0.9);

        // Warm portal lantern sconces flanking the arch
        for (const uLan of [-0.52, 0.52]) {
          const lanPt = isoPt(uLan, 0.11, 12.5);
          if (showParticles) {
            ctx.fillStyle = 'rgba(242, 201, 109, 0.22)';
            ctx.beginPath();
            ctx.arc(lanPt.x, lanPt.y, 4.6 * z, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = '#F2C96D';
          ctx.beginPath();
          ctx.arc(lanPt.x, lanPt.y, 1.9 * z, 0, Math.PI * 2);
          ctx.fill();
        }

        // "DEPOT" brass-trimmed signboard on portal parapet
        const sb0 = isoPt(-0.46, 0.125, 22.8);
        const sb1 = isoPt(0.46, 0.125, 22.8);
        const sbMidX = (sb0.x + sb1.x) * 0.5;
        const sbMidY = (sb0.y + sb1.y) * 0.5;
        const sbAngle = Math.atan2(sb1.y - sb0.y, sb1.x - sb0.x);
        if (z >= 0.42) {
          ctx.save();
          ctx.translate(sbMidX, sbMidY);
          const drawAngle = Math.cos(sbAngle) < 0 ? sbAngle + Math.PI : sbAngle;
          ctx.rotate(drawAngle);
          const bw = Math.max(22 * z, Math.hypot(sb1.x - sb0.x, sb1.y - sb0.y) * 0.82);
          const bh = 5.8 * z;
          ctx.fillStyle = '#171D24';
          ctx.fillRect(-bw * 0.5, -bh * 0.5, bw, bh);
          ctx.strokeStyle = '#C49A57';
          ctx.lineWidth = Math.max(0.7, 0.9 * z);
          ctx.strokeRect(-bw * 0.5, -bh * 0.5, bw, bh);
          ctx.fillStyle = '#E5E9EC';
          ctx.font = `700 ${Math.max(4, Math.round(4.3 * z))}px "IBM Plex Mono", monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('DEPOT', 0, 0.2 * z);
          ctx.restore();
        }
      }

      // 7. Right-side Trackside Control Cabin (lu in [0.70, 1.32], lv in [0.46, 1.18])
      drawLocalBox(0.68, 0.44, 1.34, 1.20, 0, 2.2, '#726A60', '#5A534B', '#423D37', 'stone');
      const cabin = drawLocalBox(0.72, 0.48, 1.30, 1.14, 2.2, 10.5, '#7D5745', '#5E4032', '#452E24', 'brick');
      drawLocalGable(0.68, 0.44, 1.34, 1.18, 12.7, 5.2, '#4C5661', '#373E47', false);
      // Warm lit control room window facing track
      drawLocalWallPanel(0.715, 0.64, 0.715, 0.98, 4.8, 9.6, '#E8C97A', '#261C16');
      const cabChim = isoPt(1.12, 0.64, 16.5);
      drawChimney(ctx, cabChim.x, cabChim.y, 2.8, 6.5, z, true, timeSec, b.x + b.y, '#4A332B');

      // 8. Left-side Supply Yard: timber crates & cylindrical tank (lu in [-1.32, -0.68], lv in [0.92, 1.68])
      drawLocalBox(-1.32, 0.92, -0.68, 1.66, 0, 1.6, '#5E5346', '#4A4137', '#38312A', 'wood');
      drawLocalCrate(-1.12, 1.14, 1.6, 0.20, 4.2, '#C49A57');
      drawLocalCrate(-0.88, 1.16, 1.6, 0.18, 3.6, '#A87D42');
      drawLocalCrate(-1.08, 1.42, 1.6, 0.19, 3.8, '#B8894B');
      drawCylinderAt(-0.86, 1.46, 1.6, 3.0, 1.6, 5.6, '#485E70', '#6E889E');

      // 9. Trackside Semaphore Signal Post (lu = -0.58, lv = 1.68)
      drawLocalPipe(
        [
          [-0.58, 1.68, 0],
          [-0.58, 1.68, 15.5],
        ],
        1.4,
        '#2E3740'
      );
      const sigLampPt = isoPt(-0.58, 1.68, 16.0);
      ctx.fillStyle = '#171D24';
      ctx.beginPath();
      ctx.arc(sigLampPt.x, sigLampPt.y, 2.5 * z, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#86B88A';
      ctx.beginPath();
      ctx.arc(sigLampPt.x, sigLampPt.y, 1.7 * z, 0, Math.PI * 2);
      ctx.fill();

      return Math.min(hillBase.topY, hillMid.topY, hillPeak.topY, portal.topY, cornice.topY, cabin.topY) - 6 * z;
    }

    default:
      return null;
  }
}

export { shadeHex };
