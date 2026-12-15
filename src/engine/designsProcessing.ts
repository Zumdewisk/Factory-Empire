import { drawChimney, shadeHex } from './buildingRenderer';
import { BuildingDesignContext } from './designPrimitives';

export function drawProcessingOrManufacturing(d: BuildingDesignContext): number | null {
  const {
    ctx,
    z,
    b,
    def,
    running,
    animRunning,
    showParticles,
    timeSec,
    outline,
    isoPt,
    drawLocalPoly,
    drawLocalBox,
    drawLocalGable,
    drawLocalSawtooth,
    drawLocalPipe,
    drawLocalVentFan,
    drawLocalCrate,
    drawPadBase,
    drawCylinderAt,
  } = d;

  switch (b.defId) {
    case 'stone_cutter': {
      // Masonry cutting shed + spinning diamond saw bench + jib crane + dressed stone block stacks + dust hopper
      drawPadBase('#5B6168', '#838A94');
      drawLocalBox(-0.84, -0.82, 0.04, 0.16, 0, 14, '#929AA3', '#737A82', '#555C63', 'stone', outline);
      const peakY = drawLocalGable(-0.86, -0.84, 0.06, 0.18, 14, 7, '#586068', '#737A82', true, '#41474E');

      // Dust cyclone silo on back-right
      const siloPt = drawCylinderAt(0.56, -0.52, 0, 6.2, 3.3, 21, '#68717A', '#9BA6AF', 4);
      drawLocalPipe(
        [
          [0.02, -0.45, 11],
          [0.56, -0.52, 16],
        ],
        2.2,
        '#7E8A96',
        '#B2BEC9'
      );

      // Open stone-sawing table & spinning diamond saw blade on front-right
      drawLocalBox(0.14, 0.14, 0.84, 0.78, 0, 5.5, '#6B737D', '#4D545C', '#373C42', 'metal');
      drawLocalBox(0.26, 0.28, 0.68, 0.64, 5.5, 4, '#C2C8CF', '#9FA6AE', '#7E858D', 'stone');
      const sawCtr = isoPt(0.47, 0.46, 13.5);
      ctx.save();
      ctx.translate(sawCtr.x, sawCtr.y);
      ctx.rotate(animRunning ? timeSec * 8.5 : 0.25);
      ctx.fillStyle = '#B8C4CE';
      ctx.strokeStyle = '#1D252D';
      ctx.lineWidth = Math.max(0.8, 1.1 * z);
      ctx.beginPath();
      ctx.arc(0, 0, 5.5 * z, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#C49A57';
      ctx.lineWidth = Math.max(0.9, 1.2 * z);
      ctx.beginPath();
      ctx.moveTo(-4 * z, 0);
      ctx.lineTo(4 * z, 0);
      ctx.moveTo(0, -4 * z);
      ctx.lineTo(0, 4 * z);
      ctx.stroke();
      ctx.restore();

      // Overhead saw gantry bridge
      drawLocalPipe(
        [
          [0.14, 0.46, 5.5],
          [0.14, 0.46, 15],
          [0.82, 0.46, 15],
          [0.82, 0.46, 5.5],
        ],
        1.8,
        '#C49A57',
        '#E5C27D'
      );

      // Stacked ashlar stone blocks on front-left yard
      drawLocalBox(-0.78, 0.34, -0.44, 0.72, 0, 5, '#BFC5CD', '#9BA2AA', '#798088', 'stone');
      drawLocalBox(-0.4, 0.4, -0.1, 0.74, 0, 4.5, '#B2B9C2', '#8F969E', '#6E757D', 'stone');
      drawLocalBox(-0.72, 0.4, -0.48, 0.68, 5, 4, '#CFD5DD', '#AAB1B9', '#888F96', 'stone');

      return Math.min(peakY, siloPt.y - 25 * z) - 8 * z;
    }

    case 'butcher': {
      // 1x1 Brick Butcher & Cold-Storage Shop (distinct from Bakery: refrigeration unit + canopy + meat crates)
      drawPadBase('#524844', '#756660');
      const box = drawLocalBox(-0.4, -0.4, 0.38, 0.34, 0, 14, '#A65650', '#7D423E', '#5E302D', 'brick', outline);
      const peakY = drawLocalGable(-0.42, -0.42, 0.4, 0.36, 14, 6.5, '#9C4842', '#7D423E', true);

      // Rooftop refrigeration chiller box with spinning fan
      drawLocalBox(-0.28, -0.26, 0.04, 0.04, 15, 4, '#8A95A1', '#65707A', '#4A535C', 'metal');
      drawLocalVentFan(-0.12, -0.11, 19.2, 3.6, '#35414B', '#C49A57');

      // Striped front awning & cold-room door
      const aw0 = isoPt(-0.34, 0.34, 8);
      const aw1 = isoPt(0.32, 0.34, 8);
      const aw2 = isoPt(0.32, 0.48, 5.5);
      const aw3 = isoPt(-0.34, 0.48, 5.5);
      drawLocalPoly([aw0, aw1, aw2, aw3], '#C46F65', '#1D252D', 0.8);

      // Wooden delivery crates outside
      drawLocalCrate(-0.24, 0.44, 0, 0.18, 3.5, '#8F623E');
      drawLocalCrate(0.2, 0.44, 0, 0.16, 3.0, '#785132');

      return Math.min(peakY, box.topY) - 10 * z;
    }

    case 'chemical_plant': {
      // Dedicated Chemical Synthesis Plant: Control hall + spherical reagent tanks + pipe bridge + flare/vent
      drawPadBase('#2F423E', '#4F6E67');
      const hall = drawLocalBox(-0.84, -0.82, 0.08, 0.18, 0, 16, '#5D877C', '#45665D', '#314A43', 'metal', outline);
      drawLocalBox(-0.74, -0.7, -0.1, -0.1, 16, 4.5, '#779E93', '#53786E', '#3B574F', 'metal');

      // Two cylindrical reactor columns + spherical pressurized tank sorted back-to-front
      const parts: Array<{ depth: number; draw: () => number }> = [
        {
          depth: isoPt(0.56, -0.54, 0).depth,
          draw: () => {
            const p = drawCylinderAt(0.56, -0.54, 0, 6.2, 3.4, 24, '#4B756A', '#7AB5A5', 3);
            return p.y - 27 * z;
          },
        },
        {
          depth: isoPt(0.58, 0.28, 0).depth,
          draw: () => {
            const sp = isoPt(0.58, 0.28, 9);
            const r = 8.2 * z;
            ctx.fillStyle = '#334C46';
            ctx.strokeStyle = '#182220';
            ctx.lineWidth = Math.max(0.8, 1.0 * z);
            // Support legs
            ctx.beginPath();
            ctx.moveTo(sp.x - 5 * z, sp.y + 8 * z);
            ctx.lineTo(sp.x - 3 * z, sp.y);
            ctx.moveTo(sp.x + 5 * z, sp.y + 8 * z);
            ctx.lineTo(sp.x + 3 * z, sp.y);
            ctx.stroke();
            const g = ctx.createRadialGradient(sp.x - r * 0.3, sp.y - r * 0.35, r * 0.15, sp.x, sp.y, r);
            g.addColorStop(0, '#9AD6C5');
            g.addColorStop(0.55, '#598A7D');
            g.addColorStop(1, '#2D4740');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            return sp.y - r;
          },
        },
        {
          depth: isoPt(-0.38, 0.56, 0).depth,
          draw: () => {
            const p = drawCylinderAt(-0.38, 0.56, 0, 5.2, 2.8, 16, '#5D877C', running ? '#86B88A' : '#739C90', 2);
            return p.y - 18 * z;
          },
        },
      ];
      parts.sort((a, c) => a.depth - c.depth);
      let topY = hall.topY;
      for (const p of parts) topY = Math.min(topY, p.draw());

      // Overhead chemical manifold pipes
      drawLocalPipe(
        [
          [-0.2, -0.45, 16],
          [0.56, -0.54, 19],
          [0.58, 0.28, 15],
        ],
        2.2,
        '#7AB5A5',
        '#B8EBE0'
      );
      drawLocalPipe(
        [
          [-0.38, 0.56, 13],
          [-0.38, 0.1, 13],
        ],
        1.8,
        '#C49A57'
      );

      // Active scrubber stack
      const chimPt = isoPt(-0.62, -0.58, 20);
      drawChimney(ctx, chimPt.x, chimPt.y, 3.6, 12, z, running, timeSec, b.x + 2.1, '#3D5751');

      return Math.min(topY, chimPt.y - 14 * z) - 6 * z;
    }

    case 'textile_mill': {
      // Brick Weaving Hall + 3-bay sawtooth skylights + cotton bales yard + steam exhaust stack
      drawPadBase('#4C4A46', '#746E66');
      const hall = drawLocalBox(-0.84, -0.78, 0.72, 0.34, 0, 15, '#9E856A', '#826A56', '#614F40', 'brick', outline);
      const roofTop = drawLocalSawtooth(-0.84, -0.78, 0.72, 0.34, 15, 3, 6.5, '#6B5A4C', '#9EC8DE', true);

      const chimPt = isoPt(-0.68, -0.6, 16);
      drawChimney(ctx, chimPt.x, chimPt.y, 4, 15, z, running, timeSec, b.x, '#59423B');

      // Cotton bales & dyed fabric bolts stacked on front apron
      for (let i = 0; i < 3; i++) {
        drawLocalBox(-0.68 + i * 0.32, 0.44, -0.44 + i * 0.32, 0.74, 0, 4.5, '#ECE6D8', '#D1C8B4', '#ADA390', 'none');
      }
      drawLocalBox(0.38, 0.42, 0.76, 0.76, 0, 5.5, '#C49A57', '#8F6A3B', '#694E2B', 'wood');
      drawLocalVentFan(0.48, -0.22, 20, 3.5, '#3E464F', '#C49A57');

      return Math.min(hall.topY, roofTop, chimPt.y - 16 * z) - 6 * z;
    }

    case 'clothing_factory': {
      // Garment Workshop: 2-story brick/slate atelier with clerestory roof lantern + cloth rolls + loading canopy
      drawPadBase('#464F5A', '#6A7A8C');
      const main = drawLocalBox(-0.82, -0.78, 0.82, 0.46, 0, 16, '#6A85A3', '#4A5F75', '#364657', 'brick', outline);
      const peakY = drawLocalGable(-0.84, -0.8, 0.84, 0.48, 16, 7.5, '#415263', '#5E758C', true, '#2F3B47');

      // Raised glass roof lantern along center ridge
      drawLocalBox(-0.46, -0.34, 0.46, 0.04, 21, 5, '#9BC8DE', '#6A94AB', '#4E7082', 'glass');

      // Front loading awning & fabric bolts on racks
      const aw0 = isoPt(-0.56, 0.46, 9);
      const aw1 = isoPt(0.56, 0.46, 9);
      const aw2 = isoPt(0.56, 0.72, 6.5);
      const aw3 = isoPt(-0.56, 0.72, 6.5);
      drawLocalPoly([aw0, aw1, aw2, aw3], '#C49A57', '#1D252D', 0.9);

      // Dyed fabric cylinders in front yard
      drawCylinderAt(-0.48, 0.68, 0, 3.2, 1.8, 7, '#5B7D9E', '#8AB0D4');
      drawCylinderAt(-0.2, 0.72, 0, 3.2, 1.8, 7, '#A65650', '#D17871');
      drawLocalCrate(0.46, 0.68, 0, 0.28, 4.5, '#8C6847');

      return Math.min(main.topY, peakY) - 10 * z;
    }

    case 'machinery_factory': {
      // 3x2 Heavy Machine Works: Steel assembly bay + external overhead bridge gantry crane + gear/steel yard
      drawPadBase('#3D444D', '#5F6B78');
      const bay = drawLocalBox(-1.35, -0.82, 0.45, 0.82, 0, 18, '#6C7A89', '#4B5561', '#363E47', 'metal', outline);
      const roofY = drawLocalSawtooth(-1.35, -0.82, 0.45, 0.82, 18, 3, 6.5, '#54606E', '#8AB4CC', true);

      // Dual exhaust stacks on rear bay
      const chA = isoPt(-1.05, -0.62, 20);
      const chB = isoPt(-0.45, -0.62, 20);
      drawChimney(ctx, chA.x, chA.y, 4, 14, z, running, timeSec, b.x, '#383F47');
      drawChimney(ctx, chB.x, chB.y, 4, 14, z, running, timeSec, b.y, '#383F47');

      // Outdoor steel gantry crane bay on right third (lu ∈ [0.5, 1.35])
      const trolleyU = animRunning ? 0.92 + Math.sin(timeSec * 1.6) * 0.28 : 0.92;
      drawLocalPipe(
        [
          [0.54, -0.74, 0],
          [0.54, -0.74, 21],
          [1.32, -0.74, 21],
          [1.32, -0.74, 0],
        ],
        2.0,
        '#C49A57'
      );
      drawLocalPipe(
        [
          [0.54, 0.74, 0],
          [0.54, 0.74, 21],
          [1.32, 0.74, 21],
          [1.32, 0.74, 0],
        ],
        2.0,
        '#C49A57'
      );
      drawLocalPipe(
        [
          [trolleyU, -0.74, 21.5],
          [trolleyU, 0.74, 21.5],
        ],
        2.4,
        '#D9A84E',
        '#F2CF88'
      );

      // Suspended heavy gear housing block under gantry
      const hookTop = isoPt(trolleyU, 0.05, 21.5);
      const hookBot = isoPt(trolleyU, 0.05, 11);
      ctx.strokeStyle = '#9BA6AF';
      ctx.lineWidth = Math.max(1.0, 1.4 * z);
      ctx.beginPath();
      ctx.moveTo(hookTop.x, hookTop.y);
      ctx.lineTo(hookBot.x, hookBot.y);
      ctx.stroke();
      drawLocalBox(trolleyU - 0.18, -0.15, trolleyU + 0.18, 0.25, 4, 6, '#8793A1', '#636D78', '#4A525C', 'metal');

      // Steel beams stacked at front right
      drawLocalBox(0.62, 0.44, 1.24, 0.72, 0, 3.5, '#7A8694', '#5A6470', '#3F4752', 'metal');

      return Math.min(bay.topY, roofY, chA.y - 15 * z) - 6 * z;
    }

    case 'food_processing_facility': {
      // Sanitary Food Cannery: White-green hall + twin stainless pasteurization vats + loading bay + cooling fans
      drawPadBase('#465242', '#6B7D63');
      const hall = drawLocalBox(-0.84, -0.82, 0.18, 0.78, 0, 16, '#90A884', '#5B6E52', '#44543D', 'brick', outline);
      const roofY = drawLocalGable(-0.86, -0.84, 0.2, 0.8, 16, 6, '#718A66', '#5B6E52', false);

      // Rooftop refrigeration fans
      drawLocalVentFan(-0.34, -0.34, 21, 3.8, '#3B4539', '#C8D6C0');
      drawLocalVentFan(-0.34, 0.28, 21, 3.8, '#3B4539', '#C8D6C0');

      // Twin stainless-steel food vats on right side sorted by depth
      const vatA = isoPt(0.56, -0.45, 0);
      const vatB = isoPt(0.56, 0.35, 0);
      const vats = [
        { pt: vatA, lu: 0.56, lv: -0.45 },
        { pt: vatB, lu: 0.56, lv: 0.35 },
      ].sort((a, c) => a.pt.depth - c.pt.depth);
      for (const v of vats) {
        drawCylinderAt(v.lu, v.lv, 0, 7.2, 3.9, 17, '#A7B4BD', '#DCE4EB', 3);
      }

      // Stainless overhead food-grade pipe bridge
      drawLocalPipe(
        [
          [0.12, -0.45, 14],
          [0.56, -0.45, 14],
          [0.56, 0.35, 14],
        ],
        2.0,
        '#B8C4CE',
        '#E5E9EC'
      );

      return Math.min(hall.topY, roofY) - 10 * z;
    }

    case 'tool_workshop': {
      // Blacksmith & Tool Forge: Stone/timber smithy + glowing hearth chimney + grinding wheel + anvil & racks
      drawPadBase('#4E4741', '#756A61');
      const smithy = drawLocalBox(-0.84, -0.82, 0.14, 0.24, 0, 14, '#8A7A6D', '#645A52', '#4A423C', 'brick', outline);
      const peakY = drawLocalGable(-0.86, -0.84, 0.16, 0.26, 14, 7.5, '#6E4C3E', '#645A52', true);

      // Stone forge chimney on back-left
      const chimPt = isoPt(-0.6, -0.58, 17);
      drawChimney(ctx, chimPt.x, chimPt.y, 4.8, 15, z, running, timeSec, b.x + 0.7, '#4F443E');

      // Open front-right forge apron with glowing quench hearth & rotating grindstone
      drawLocalBox(0.22, -0.56, 0.78, -0.06, 0, 8, '#544B46', '#3D3733', '#2B2724', 'stone');
      if (showParticles) {
        const glow = isoPt(0.5, -0.06, 5);
        ctx.fillStyle = `rgba(240, 145, 52, ${0.65 + Math.sin(timeSec * 8) * 0.25})`;
        ctx.beginPath();
        ctx.arc(glow.x, glow.y, 3.2 * z, 0, Math.PI * 2);
        ctx.fill();
      }

      // Spinning grindstone wheel on wooden frame
      const grCtr = isoPt(0.48, 0.48, 7.5);
      drawLocalBox(0.28, 0.34, 0.68, 0.62, 0, 4.5, '#7C5436', '#5C3D26', '#422B1A', 'wood');
      ctx.save();
      ctx.translate(grCtr.x, grCtr.y);
      ctx.rotate(animRunning ? timeSec * 5 : 0);
      ctx.fillStyle = '#9EA6AE';
      ctx.strokeStyle = '#242A30';
      ctx.lineWidth = Math.max(0.8, 1.0 * z);
      ctx.beginPath();
      ctx.arc(0, 0, 4.2 * z, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Tool & timber rack in front-left
      drawLocalCrate(-0.56, 0.56, 0, 0.28, 4.5, '#8D5B36');
      drawLocalBox(-0.24, 0.44, 0.08, 0.74, 0, 3.5, '#7A8694', '#5A6470', '#3E454E', 'metal');

      return Math.min(smithy.topY, peakY, chimPt.y - 16 * z) - 6 * z;
    }

    case 'furniture_factory': {
      // Joinery & Cabinetry Works: Timber workshop + exterior sawdust cyclone + drying shed + stacked lumber
      drawPadBase('#524436', '#7A634C');
      const hall = drawLocalBox(-0.84, -0.82, 0.24, 0.34, 0, 15, '#A86E48', '#7D5134', '#5C3B26', 'wood', outline);
      const peakY = drawLocalGable(-0.86, -0.84, 0.26, 0.36, 15, 7.5, '#8A5636', '#7D5134', true, '#4D2F1C');

      // Sawdust extraction pipe & collector cyclone on right
      const cycPt = drawCylinderAt(0.58, -0.34, 0, 6.2, 3.4, 21, '#8C96A1', '#C49A57', 4);
      drawLocalPipe(
        [
          [0.2, -0.34, 13],
          [0.58, -0.34, 17],
        ],
        2.2,
        '#9AA6B2',
        '#CED6DE'
      );

      // Stacked finished timber planks & furniture crates on front apron
      drawLocalBox(-0.74, 0.46, -0.22, 0.78, 0, 4, '#C78F56', '#9C683E', '#784E2D', 'wood');
      drawLocalCrate(0.18, 0.56, 0, 0.28, 5, '#B57B4C');
      drawLocalCrate(0.56, 0.52, 0, 0.3, 6, '#9C683E');

      return Math.min(hall.topY, peakY, cycPt.y - 25 * z) - 6 * z;
    }

    case 'construction_materials_factory': {
      // Prefab Architectural Plant: Brick/steel yard + glass plate racks + brick pallets + jib crane
      drawPadBase('#524B45', '#786D63');
      const plant = drawLocalBox(-0.84, -0.82, 0.16, 0.16, 0, 16, '#9A8876', '#736557', '#54493E', 'brick', outline);
      const roofY = drawLocalSawtooth(-0.84, -0.82, 0.16, 0.16, 16, 2, 6, '#6B5E52', '#9BC8DE', true);

      // Brick pallet stacks (front-left)
      drawLocalBox(-0.76, 0.34, -0.34, 0.74, 0, 5.5, '#B55B45', '#914332', '#6E3224', 'brick');
      drawLocalBox(-0.72, 0.38, -0.38, 0.7, 5.5, 4, '#C46850', '#9C4B38', '#783829', 'brick');

      // Glazed plate-glass A-frame rack (front-right)
      drawLocalBox(0.32, 0.32, 0.78, 0.72, 0, 2, '#5C646E', '#434A52', '#2E343B', 'metal');
      const gl0 = isoPt(0.38, 0.52, 2);
      const gl1 = isoPt(0.72, 0.52, 2);
      const gl2 = isoPt(0.72, 0.52, 12);
      const gl3 = isoPt(0.38, 0.52, 12);
      drawLocalPoly([gl0, gl1, gl2, gl3], '#8BC4DA', '#35414B', 1.1);

      // Yard loading crane mast on back-right
      const mastBase = isoPt(0.58, -0.45, 0);
      const mastTop = isoPt(0.58, -0.45, 25);
      const boomEnd = isoPt(0.58 + (animRunning ? Math.sin(timeSec * 1.5) * 0.15 : 0), 0.25, 23);
      ctx.strokeStyle = '#C49A57';
      ctx.lineWidth = Math.max(2.0, 2.6 * z);
      ctx.beginPath();
      ctx.moveTo(mastBase.x, mastBase.y);
      ctx.lineTo(mastTop.x, mastTop.y);
      ctx.lineTo(boomEnd.x, boomEnd.y);
      ctx.stroke();

      return Math.min(plant.topY, roofY, mastTop.y) - 8 * z;
    }

    case 'electronics_factory': {
      // 3x2 Cutaway Clean-Room Electronic Factory: warm concrete hull, front loading vestibule,
      // covered HVAC roof wing with 3 vents, terracotta parapet trim, and open assembly bay with PCBs + orange robotic arms
      drawPadBase('#4B4843', '#7A7266');

      // Main lower concrete industrial hall
      const hull = drawLocalBox(-1.32, -0.82, 1.32, 0.82, 0, 12.5, '#C8BCA8', '#B5A892', '#8D816E', 'stone', outline);

      // Front-left loading dock vestibule & dark bay door + exterior vents/windows/pipes (drawn on front faces)
      const hullCenterDepth = isoPt(0, 0, 0).depth;
      const frontSideU = isoPt(0, 0.82, 0).depth >= hullCenterDepth;
      const frontSideV = isoPt(1.32, 0, 0).depth >= hullCenterDepth;

      if (frontSideU) {
        // Loading bay portico on front-left wall
        drawLocalBox(-1.08, 0.72, -0.44, 0.96, 0, 9.8, '#D2C4AC', '#B5A68E', '#8F806B', 'stone', outline);
        d.drawLocalWallPanel(-0.98, 0.965, -0.54, 0.965, 0.2, 7.6, '#1E2228', '#4A4338');
        // Status panel & windows along lower hull
        d.drawLocalWallPanel(-0.34, 0.825, -0.26, 0.825, 3.0, 5.4, running ? '#5EE084' : '#C95A49', '#25292E');
        for (const wu of [-0.08, 0.24, 0.68, 0.96]) {
          d.drawLocalWallPanel(wu - 0.10, 0.825, wu + 0.10, 0.825, 7.2, 10.2, running ? '#76A9C9' : '#435361', '#2B3036');
        }
        // Wall louver vent box & vertical exterior pipes
        drawLocalBox(0.32, 0.82, 0.56, 0.90, 4.0, 5.2, '#99A3AD', '#7B858F', '#5E666E', 'metal');
        for (const pu of [-0.18, 0.12, 1.16]) {
          drawLocalPipe(
            [
              [pu, 0.86, 0],
              [pu, 0.86, 12.2],
            ],
            1.4,
            '#7C8794'
          );
        }
      } else {
        // Opposite wall (v = -0.82) windows/pipes when rotated 180 deg
        for (const wu of [-0.90, -0.50, 0.10, 0.65]) {
          d.drawLocalWallPanel(wu - 0.10, -0.825, wu + 0.10, -0.825, 7.2, 10.2, running ? '#76A9C9' : '#435361', '#2B3036');
        }
      }

      if (frontSideV) {
        drawLocalBox(1.32, -0.45, 1.40, -0.05, 0, 7.5, '#99A3AD', '#7B858F', '#5E666E', 'metal');
        for (const wv of [0.15, 0.48]) {
          d.drawLocalWallPanel(1.325, wv - 0.12, 1.325, wv + 0.12, 7.2, 10.2, running ? '#76A9C9' : '#435361', '#2B3036');
        }
      } else {
        drawLocalBox(-1.40, -0.35, -1.32, 0.25, 0, 8.5, '#99A3AD', '#7B858F', '#5E666E', 'metal');
      }

      // Upper section: Left enclosed HVAC roof wing vs Right cutaway cleanroom assembly bay
      const interiorDepth = isoPt(0.45, 0, 12.5).depth;

      // Dark slate cleanroom floor inside cutaway bay
      drawLocalPoly(
        [isoPt(-0.44, -0.80, 12.6), isoPt(1.30, -0.80, 12.6), isoPt(1.30, 0.80, 12.6), isoPt(-0.44, 0.80, 12.6)],
        '#46505C',
        '#252B33',
        0.9
      );

      const drawParapetWall = (u0: number, v0: number, u1: number, v1: number, tall: boolean) => {
        const h = tall ? 8.0 : 2.6;
        drawLocalBox(u0, v0, u1, v1, 12.5, h, '#99A2AD', '#7B8591', '#5B646E', 'metal', outline);
        drawLocalBox(u0 - 0.01, v0 - 0.01, u1 + 0.01, v1 + 0.01, 12.5 + h, 1.5, '#E08A52', '#BA6836', '#8C4B24', 'metal');
      };

      const parapetDefs = [
        { u0: -0.44, v0: -0.82, u1: 1.32, v1: -0.68, depth: isoPt(0.44, -0.75, 12.5).depth },
        { u0: 1.18, v0: -0.82, u1: 1.32, v1: 0.82, depth: isoPt(1.25, 0, 12.5).depth },
        { u0: -0.44, v0: 0.68, u1: 1.32, v1: 0.82, depth: isoPt(0.44, 0.75, 12.5).depth },
      ];
      const backWalls = parapetDefs.filter((w) => w.depth < interiorDepth).sort((a, c) => a.depth - c.depth);
      const frontWalls = parapetDefs.filter((w) => w.depth >= interiorDepth).sort((a, c) => a.depth - c.depth);

      // Left HVAC roof wing & right cleanroom contents sorted properly
      const drawLeftRoofWing = (): number => {
        const roofWing = drawLocalBox(-1.32, -0.82, -0.42, 0.82, 12.5, 8.0, '#9DA6B0', '#B5A892', '#7D7260', 'metal', outline);
        // Terracotta parapet collar around the 4 roof edges
        drawLocalBox(-1.34, -0.84, -0.40, -0.70, 20.5, 1.5, '#E08A52', '#BA6836', '#8C4B24', 'metal');
        drawLocalBox(-1.34, 0.68, -0.40, 0.84, 20.5, 1.5, '#E08A52', '#BA6836', '#8C4B24', 'metal');
        drawLocalBox(-1.34, -0.84, -1.20, 0.84, 20.5, 1.5, '#E08A52', '#BA6836', '#8C4B24', 'metal');
        drawLocalBox(-0.54, -0.84, -0.40, 0.84, 20.5, 1.5, '#E08A52', '#BA6836', '#8C4B24', 'metal');
        // 3 rooftop HVAC vent fans
        drawLocalVentFan(-0.92, -0.34, 20.7, 3.8, '#4F5A66', '#B8C2CC');
        drawLocalVentFan(-0.88, 0.24, 20.7, 3.8, '#4F5A66', '#B8C2CC');
        drawLocalVentFan(-0.68, -0.06, 20.7, 3.2, '#4F5A66', '#B8C2CC');
        return roofWing.topY - 2 * z;
      };

      const drawCleanroomInterior = () => {
        // Interior wall control cabinet
        drawLocalBox(-0.36, -0.58, -0.22, 0.10, 12.6, 6.2, '#5F6D7A', '#444F59', '#323A42', 'metal');
        // Two PCB assembly benches + articulated orange robotic arms, sorted back-to-front
        const stations = [
          { bu: 0.04, bv: -0.18, phase: 0 },
          { bu: 0.68, bv: 0.14, phase: 2.1 },
        ].sort((a, c) => isoPt(a.bu, a.bv, 12.6).depth - isoPt(c.bu, c.bv, 12.6).depth);

        for (const st of stations) {
          // Workbench base
          drawLocalBox(st.bu - 0.22, st.bv - 0.18, st.bu + 0.22, st.bv + 0.18, 12.6, 2.2, '#343D47', '#252C34', '#1B2026', 'metal');
          // Glowing green PCB board on top of bench
          drawLocalBox(st.bu - 0.16, st.bv - 0.12, st.bu + 0.16, st.bv + 0.12, 14.8, 0.6, '#38BF68', '#227D42', '#195E31', 'none');
          // Tiny gold IC chips on PCB
          drawLocalBox(st.bu - 0.05, st.bv - 0.05, st.bu + 0.05, st.bv + 0.05, 15.4, 0.5, '#F2C94C', '#C49A34', '#947222', 'none');

          // Articulated orange robotic arm mounted beside the bench
          const shoulder = isoPt(st.bu - 0.18, st.bv - 0.24, 15.2);
          const sway = animRunning ? Math.sin(timeSec * 3.2 + st.phase) * 3.8 * z : Math.cos(st.phase) * 1.5 * z;
          const bob = animRunning ? Math.cos(timeSec * 6.4 + st.phase) * 1.3 * z : 0;
          const elbow = { x: shoulder.x + sway * 0.4, y: shoulder.y - 7.5 * z + bob * 0.5 };
          const wrist = isoPt(st.bu + 0.02, st.bv, 16.4);
          const tipX = wrist.x + sway * 0.5;
          const tipY = wrist.y + bob;

          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.strokeStyle = '#1E1A18';
          ctx.lineWidth = Math.max(2.3, 3.4 * z);
          ctx.beginPath();
          ctx.moveTo(shoulder.x, shoulder.y);
          ctx.lineTo(elbow.x, elbow.y);
          ctx.lineTo(tipX, tipY);
          ctx.stroke();

          ctx.strokeStyle = '#E08A52';
          ctx.lineWidth = Math.max(1.4, 2.1 * z);
          ctx.beginPath();
          ctx.moveTo(shoulder.x, shoulder.y);
          ctx.lineTo(elbow.x, elbow.y);
          ctx.lineTo(tipX, tipY);
          ctx.stroke();

          ctx.fillStyle = '#F2C94C';
          ctx.beginPath();
          ctx.arc(elbow.x, elbow.y, 1.3 * z, 0, Math.PI * 2);
          ctx.fill();
          ctx.lineCap = 'butt';
          ctx.lineJoin = 'miter';
        }
      };

      const leftWingDepth = isoPt(-0.87, 0, 12.5).depth;
      let topY = hull.topY;

      for (const w of backWalls) drawParapetWall(w.u0, w.v0, w.u1, w.v1, true);
      if (leftWingDepth < interiorDepth) {
        topY = Math.min(topY, drawLeftRoofWing());
        drawCleanroomInterior();
      } else {
        drawCleanroomInterior();
        topY = Math.min(topY, drawLeftRoofWing());
      }
      for (const w of frontWalls) drawParapetWall(w.u0, w.v0, w.u1, w.v1, false);

      return topY - 6 * z;
    }

    case 'vehicle_factory': {
      // 3x3 Automotive & Truck Assembly Plant: Multi-bay factory + paint booth vents + vehicle chassis yard
      drawPadBase('#3B312E', '#5E4B45');
      const hall = drawLocalBox(-1.35, -1.32, 0.38, 1.25, 0, 20, '#915747', '#694035', '#4D2E26', 'metal', outline);
      const roofY = drawLocalSawtooth(-1.35, -1.32, 0.38, 1.25, 20, 3, 7, '#6E463B', '#9BC8DE', false);

      // Paint-booth exhaust stacks & rooftop ductwork
      const chA = isoPt(-1.05, -0.95, 22);
      const chB = isoPt(-1.05, 0.15, 22);
      drawChimney(ctx, chA.x, chA.y, 4.2, 13, z, running, timeSec, b.x, '#4A525C');
      drawChimney(ctx, chB.x, chB.y, 4.2, 13, z, running, timeSec, b.y, '#4A525C');

      // Right-side assembly apron with overhead rail & two finished vehicle bodies
      drawLocalBox(0.45, -1.2, 1.32, 1.25, 0, 2.2, '#4A525C', '#383F48', '#262B32', 'metal');
      drawLocalPipe(
        [
          [0.52, -1.1, 2.2],
          [0.52, -1.1, 18],
          [1.24, -1.1, 18],
          [1.24, -1.1, 2.2],
        ],
        1.8,
        '#C49A57'
      );

      // Assembled vehicle chassis #1 & #2 on shipping apron
      for (const lvPos of [-0.45, 0.55]) {
        drawLocalBox(0.62, lvPos - 0.25, 1.18, lvPos + 0.25, 2.2, 4.5, '#C49A57', '#8F6A3B', '#664B29', 'metal');
        drawLocalBox(0.72, lvPos - 0.2, 1.02, lvPos + 0.2, 6.7, 3.5, '#9BC8DE', '#5B7C8F', '#425B69', 'glass');
      }

      return Math.min(hall.topY, roofY, chA.y - 14 * z) - 6 * z;
    }

    case 'advanced_component_factory': {
      // 3x3 Era 6 High-Tech Robotics Fab: Stepped titanium-glass cleanroom + cryo-synthesis dome +
      // depth-sorted HV capacitor yard + overhead gantry assembly deck + dual articulated robotic arms
      drawPadBase('#1E2733', '#4F7799');
      const detailMode = z >= 0.45;
      let minTopY = Infinity;

      // Subtle floor markings on pad apron
      if (detailMode) {
        drawLocalPoly(
          [isoPt(-1.38, 0.36, 0.2), isoPt(1.38, 0.36, 0.2), isoPt(1.38, 1.34, 0.2), isoPt(-1.38, 1.34, 0.2)],
          'rgba(32, 46, 62, 0.55)',
          'rgba(105, 168, 212, 0.32)',
          0.7
        );
      }

      // Helper to draw an articulated 3D-shaded robotic arm with cylindrical servo turret & claw
      const drawRoboticArm = (
        baseU: number,
        baseV: number,
        baseElev: number,
        armCol: string,
        armHighlight: string,
        phaseOffset: number,
        reachScale = 1.0
      ) => {
        drawCylinderAt(baseU, baseV, baseElev, 3.6 * reachScale, 2.0 * reachScale, 3.2, '#2B3642', '#52657A');
        const shoulder = isoPt(baseU, baseV, baseElev + 3.2);
        const swing = animRunning ? Math.sin(timeSec * 3.1 + phaseOffset) * 6.8 * z * reachScale : Math.cos(phaseOffset) * 2.5 * z;
        const bob = animRunning ? Math.cos(timeSec * 6.2 + phaseOffset) * 2.2 * z * reachScale : 0;
        const elbow = {
          x: shoulder.x + swing * 0.48,
          y: shoulder.y - 11.5 * z * reachScale + bob * 0.5,
        };
        const wrist = {
          x: shoulder.x + swing,
          y: shoulder.y - 6.2 * z * reachScale + bob,
        };

        // Dark outer casing + colored arm + metallic specular strip
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#141A21';
        ctx.lineWidth = Math.max(2.6, 3.8 * z * reachScale);
        ctx.beginPath();
        ctx.moveTo(shoulder.x, shoulder.y);
        ctx.lineTo(elbow.x, elbow.y);
        ctx.lineTo(wrist.x, wrist.y);
        ctx.stroke();

        ctx.strokeStyle = armCol;
        ctx.lineWidth = Math.max(1.8, 2.5 * z * reachScale);
        ctx.beginPath();
        ctx.moveTo(shoulder.x, shoulder.y);
        ctx.lineTo(elbow.x, elbow.y);
        ctx.lineTo(wrist.x, wrist.y);
        ctx.stroke();

        if (detailMode) {
          ctx.strokeStyle = armHighlight;
          ctx.lineWidth = Math.max(0.8, 1.0 * z * reachScale);
          ctx.beginPath();
          ctx.moveTo(shoulder.x, shoulder.y - 0.5 * z);
          ctx.lineTo(elbow.x, elbow.y - 0.5 * z);
          ctx.lineTo(wrist.x, wrist.y - 0.5 * z);
          ctx.stroke();
        }
        ctx.lineCap = 'butt';
        ctx.lineJoin = 'miter';

        // Servo joint hub & glowing status ring
        ctx.fillStyle = '#1F2833';
        ctx.beginPath();
        ctx.arc(elbow.x, elbow.y, 2.4 * z * reachScale, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = running ? '#8CE0FF' : '#94A6B8';
        ctx.beginPath();
        ctx.arc(elbow.x, elbow.y, 1.3 * z * reachScale, 0, Math.PI * 2);
        ctx.fill();

        // Dual-prong precision end-effector & occasional assembly spark
        ctx.strokeStyle = '#DCE6F0';
        ctx.lineWidth = Math.max(0.9, 1.2 * z);
        ctx.beginPath();
        ctx.moveTo(wrist.x - 1.6 * z, wrist.y + 2.2 * z);
        ctx.lineTo(wrist.x, wrist.y);
        ctx.lineTo(wrist.x + 1.6 * z, wrist.y + 2.2 * z);
        ctx.stroke();

        if (showParticles && Math.sin(timeSec * 14 + phaseOffset) > 0.72) {
          ctx.fillStyle = '#FFE082';
          ctx.beginPath();
          ctx.arc(wrist.x, wrist.y + 2.2 * z, 2.2 * z, 0, Math.PI * 2);
          ctx.fill();
        }
      };

      // Build depth-sorted sub-assemblies across the 3x3 pad so all 4 rotations render cleanly
      const modules: Array<{ depth: number; draw: () => void }> = [];

      // 1. Main Stepped Titanium & Glass Cleanroom Complex (back-left quadrant)
      modules.push({
        depth: isoPt(-0.44, -0.5, 0).depth,
        draw: () => {
          // Armored foundation skirt
          drawLocalBox(-1.36, -1.36, 0.48, 0.36, 0, 5.2, '#4A5B6E', '#33404F', '#232C38', 'metal', outline);
          // Main glazed cleanroom hall
          const bay = drawLocalBox(-1.32, -1.32, 0.44, 0.32, 5.2, 15.5, '#68839E', '#3D5770', '#2B3E52', 'glass', outline);
          // Glowing cyan cleanroom trim line & titanium pillars strictly on front-facing walls
          const bayCorners: Array<[number, number]> = [
            [-1.33, -1.33],
            [0.45, -1.33],
            [0.45, 0.33],
            [-1.33, 0.33],
          ];
          let frontIdx = 0;
          let maxCornerDepth = -Infinity;
          for (let ci = 0; ci < 4; ci++) {
            const d = isoPt(bayCorners[ci][0], bayCorners[ci][1], 5.2).depth;
            if (d > maxCornerDepth) {
              maxCornerDepth = d;
              frontIdx = ci;
            }
          }
          const sideA = bayCorners[(frontIdx + 3) % 4];
          const frontC = bayCorners[frontIdx];
          const sideB = bayCorners[(frontIdx + 1) % 4];

          const trimCol = running ? '#6ED3FF' : '#58748C';
          drawLocalPipe(
            [
              [sideA[0], sideA[1], 18.5],
              [frontC[0], frontC[1], 18.5],
              [sideB[0], sideB[1], 18.5],
            ],
            1.2,
            trimCol,
            '#D4F3FF'
          );

          if (detailMode) {
            const pillars: Array<[number, number]> = [
              sideA,
              [(sideA[0] + frontC[0]) * 0.5, (sideA[1] + frontC[1]) * 0.5],
              frontC,
              [(frontC[0] + sideB[0]) * 0.5, (frontC[1] + sideB[1]) * 0.5],
              sideB,
            ];
            for (const [pu, pv] of pillars) {
              drawLocalPipe(
                [
                  [pu, pv, 5.2],
                  [pu, pv, 20.7],
                ],
                1.5,
                '#7D91A8'
              );
            }
          }

          // Second-tier cleanroom penthouse & HEPA filtration deck
          const upper = drawLocalBox(-1.14, -1.14, 0.26, 0.14, 20.7, 6.2, '#7D92A8', '#4F6278', '#384657', 'metal');
          drawLocalVentFan(-0.82, -0.5, 27.1, 3.8, '#2C3745', '#7ED4FA');
          drawLocalVentFan(-0.08, -0.5, 27.1, 3.8, '#2C3745', '#7ED4FA');

          // Pressurized Cryo-Synthesis / AI Core Dome on roof
          const dome = drawCylinderAt(-0.46, -0.52, 26.9, 10.5, 5.6, 8.5, '#41556B', running ? '#82CEF2' : '#65809E', 5.5);
          // Sensor mast & beacon above dome
          const mastBase = isoPt(-0.46, -0.52, 39.5);
          const mastTop = isoPt(-0.46, -0.52, 47.5);
          ctx.strokeStyle = '#B8CCE0';
          ctx.lineWidth = Math.max(1.0, 1.5 * z);
          ctx.beginPath();
          ctx.moveTo(mastBase.x, mastBase.y);
          ctx.lineTo(mastTop.x, mastTop.y);
          ctx.stroke();
          ctx.fillStyle = running ? '#7CE2FF' : '#738599';
          ctx.beginPath();
          ctx.arc(mastTop.x, mastTop.y, 1.7 * z, 0, Math.PI * 2);
          ctx.fill();

          minTopY = Math.min(minTopY, bay.topY, upper.topY, dome.y - 16 * z, mastTop.y - 4 * z);
        },
      });

      // 2. Overhead Coolant & Power Conduit Bridge between Main Hall and Capacitor Yard
      modules.push({
        depth: isoPt(0.56, -0.52, 18).depth,
        draw: () => {
          drawLocalPipe(
            [
              [0.36, -0.88, 17],
              [0.98, -0.88, 17],
            ],
            2.2,
            running ? '#E5B756' : '#738294',
            '#FFE49E'
          );
          drawLocalPipe(
            [
              [0.36, -0.18, 15.5],
              [0.98, -0.18, 15.5],
            ],
            2.2,
            running ? '#75C9ED' : '#64768A',
            '#CBEFFF'
          );
        },
      });

      // 3. Cryo-Power & Dual Capacitor Cooling Yard (right apron)
      modules.push({
        depth: isoPt(0.98, -0.5, 0).depth,
        draw: () => {
          drawLocalBox(0.64, -1.26, 1.32, 0.24, 0, 3.2, '#536478', '#3B4857', '#29333E', 'metal');
          const capTowers = [
            { lu: 0.98, lv: -0.88, h: 20, capCol: running ? '#E5B756' : '#68788C', ringCol: '#FFE08A' },
            { lu: 0.98, lv: -0.18, h: 17.5, capCol: running ? '#75C9ED' : '#68788C', ringCol: '#9EE4FF' },
          ]
            .map((t) => ({ ...t, d: isoPt(t.lu, t.lv, 3.2).depth }))
            .sort((a, c) => a.d - c.d);

          for (const t of capTowers) {
            const top = drawCylinderAt(t.lu, t.lv, 3.2, 6.2, 3.4, t.h, '#344457', t.capCol, 2.8);
            // Mid-height energy status collar ring
            if (running && detailMode) {
              const rPt = isoPt(t.lu, t.lv, 3.2 + t.h * 0.55);
              ctx.strokeStyle = t.ringCol;
              ctx.lineWidth = Math.max(1.2, 1.6 * z);
              ctx.beginPath();
              ctx.ellipse(rPt.x, rPt.y, 6.2 * z, 3.3 * z, 0, 0, Math.PI);
              ctx.stroke();
            }
            minTopY = Math.min(minTopY, top.y - 22 * z);
          }
        },
      });

      // 4. Open Automated Robotics Assembly & Calibration Deck (front-left quadrant)
      modules.push({
        depth: isoPt(-0.44, 0.85, 0).depth,
        draw: () => {
          drawLocalBox(-1.3, 0.44, 0.44, 1.28, 0, 2.6, '#435363', '#2E3945', '#1F2730', 'metal');

          // Overhead steel-amber gantry arch spanning the assembly deck
          drawLocalPipe(
            [
              [-1.16, 0.86, 2.6],
              [-1.16, 0.86, 15.5],
              [0.3, 0.86, 15.5],
              [0.3, 0.86, 2.6],
            ],
            1.7,
            '#C49A57',
            '#EDD095'
          );

          // Depth-sort central chassis jig & dual articulated robotic arms together
          const assemblyItems: Array<{ d: number; render: () => void }> = [
            {
              d: isoPt(-0.43, 0.87, 2.6).depth,
              render: () => {
                drawLocalBox(-0.68, 0.68, -0.18, 1.06, 2.6, 4.2, '#7391A8', '#4F677A', '#364754', 'metal');
                drawLocalBox(-0.54, 0.76, -0.32, 0.98, 6.8, 2.8, running ? '#7AD7FF' : '#5E758A', '#448BB0', '#2E627D', 'glass');
              },
            },
            {
              d: isoPt(-1.04, 0.94, 2.6).depth,
              render: () => drawRoboticArm(-1.04, 0.94, 2.6, '#D6A449', '#FCE1A6', 0, 0.95),
            },
            {
              d: isoPt(0.14, 0.86, 2.6).depth,
              render: () => drawRoboticArm(0.14, 0.86, 2.6, '#7AB4D6', '#CDEEFF', Math.PI, 0.95),
            },
          ];
          assemblyItems.sort((a, c) => a.d - c.d);
          for (const item of assemblyItems) item.render();
        },
      });

      // 5. Automated Output Cargo & Calibration Dock (front-right quadrant)
      modules.push({
        depth: isoPt(0.95, 0.84, 0).depth,
        draw: () => {
          drawLocalBox(0.62, 0.44, 1.28, 1.26, 0, 2.4, '#4B5A6B', '#333F4D', '#232B36', 'metal');
          // Precision robotic shipping container pods + loader arm sorted by depth
          const dockItems: Array<{ d: number; render: () => void }> = [
            {
              d: isoPt(0.85, 0.66, 2.4).depth,
              render: () => drawLocalBox(0.7, 0.52, 1.0, 0.8, 2.4, 4.5, '#9CB0C4', '#687C91', '#4A5969', 'metal'),
            },
            {
              d: isoPt(1.09, 0.98, 2.4).depth,
              render: () => drawLocalBox(0.96, 0.84, 1.22, 1.12, 2.4, 5.5, '#9CB0C4', '#687C91', '#4A5969', 'metal'),
            },
            {
              d: isoPt(0.76, 1.04, 2.4).depth,
              render: () => drawRoboticArm(0.76, 1.04, 2.4, '#D6A449', '#FCE1A6', 1.2, 0.82),
            },
          ];
          dockItems.sort((a, c) => a.d - c.d);
          for (const item of dockItems) item.render();
        },
      });

      modules.sort((a, c) => a.depth - c.depth);
      for (const m of modules) m.draw();

      return minTopY - 6 * z;
    }

    default:
      return null;
  }
}
