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
      // 3x2 Clean-Room Silicon & PCB Plant: Sealed glass/steel cleanroom + HEPA filter banks + nitrogen tank + roof bus
      drawPadBase('#293E38', '#466B61');
      const main = drawLocalBox(-1.32, -0.82, 0.72, 0.82, 0, 17, '#4E7A6D', '#345249', '#253B34', 'glass', outline);
      drawLocalBox(-1.18, -0.68, 0.58, 0.68, 17, 3.5, '#688F83', '#46635B', '#314741', 'metal');

      // 3 spinning clean-room HEPA condenser fans on roof
      drawLocalVentFan(-0.82, 0, 20.8, 4.2, '#242E38', '#86B88A');
      drawLocalVentFan(-0.22, 0, 20.8, 4.2, '#242E38', '#86B88A');
      drawLocalVentFan(0.36, 0, 20.8, 4.2, '#242E38', '#86B88A');

      // Cryogenic nitrogen / chemical feed tanks on right yard
      const tA = drawCylinderAt(1.06, -0.44, 0, 5.5, 3.0, 20, '#8FA2B0', '#DCE6ED', 3);
      const tB = drawCylinderAt(1.06, 0.38, 0, 5.5, 3.0, 17, '#648C82', '#9ED1C4', 2);
      drawLocalPipe(
        [
          [0.58, -0.44, 15],
          [1.06, -0.44, 15],
          [1.06, 0.38, 14],
        ],
        2.0,
        '#86B88A',
        '#C2E8C5'
      );

      // Precision alignment pulse strip along facade
      if (showParticles) {
        const sA = isoPt(-1.1, 0.83, 12);
        const sB = isoPt(0.5, 0.83, 12);
        ctx.strokeStyle = '#86B88A';
        ctx.lineWidth = Math.max(1.3, 1.8 * z);
        ctx.beginPath();
        ctx.moveTo(sA.x, sA.y);
        ctx.lineTo(sB.x, sB.y);
        ctx.stroke();
      }

      return Math.min(main.topY, tA.y - 23 * z, tB.y - 20 * z) - 6 * z;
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
      // 3x3 Era 6 High-Tech Robotics Fab: Modular cleanroom bay + cryo cooling dome + dual capacitors + robotic loader arm
      drawPadBase('#27313D', '#4A5E73');
      const bay = drawLocalBox(-1.32, -1.32, 0.62, 0.72, 0, 19, '#5D6C82', '#3E4857', '#2C3440', 'glass', outline);
      drawLocalBox(-1.12, -1.12, 0.42, 0.52, 19, 4, '#73859E', '#4B586B', '#343E4D', 'metal');

      // Central pressurized synthesis dome on roof
      const dome = drawCylinderAt(-0.35, -0.3, 23, 12, 6.5, 9, '#4B5E75', running ? '#7DB9DE' : '#65809E', 5);

      // Twin capacitor towers on right apron
      drawCylinderAt(1.02, -0.82, 0, 6.2, 3.4, 21, '#3B4B5E', running ? '#E5B756' : '#68788C', 2);
      drawCylinderAt(1.02, -0.1, 0, 6.2, 3.4, 18, '#3B4B5E', running ? '#7DB9DE' : '#68788C', 2);

      // Articulated amber robotic test arm on front apron
      const armBase = isoPt(0.9, 0.85, 1.5);
      const swing = animRunning ? Math.sin(timeSec * 3.0) * 6 * z : 2 * z;
      const joint = { x: armBase.x + swing * 0.5, y: armBase.y - 14 * z };
      const tip = { x: armBase.x + swing, y: armBase.y - 7 * z };
      ctx.strokeStyle = '#C49A57';
      ctx.lineWidth = Math.max(2.0, 2.8 * z);
      ctx.beginPath();
      ctx.moveTo(armBase.x, armBase.y);
      ctx.lineTo(joint.x, joint.y);
      ctx.lineTo(tip.x, tip.y);
      ctx.stroke();
      ctx.fillStyle = '#E5E9EC';
      ctx.beginPath();
      ctx.arc(joint.x, joint.y, 2.2 * z, 0, Math.PI * 2);
      ctx.fill();

      return Math.min(bay.topY, dome.y - 14 * z) - 6 * z;
    }

    default:
      return null;
  }
}
