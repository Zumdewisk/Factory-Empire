import { getRenderEffectsConfig } from './stateCache';
import { drawChimney } from './buildingRenderer';
import { BuildingDesignContext } from './designPrimitives';

export function drawEra8Machine(d: BuildingDesignContext): number | null {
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
    drawLocalPipe,
    drawLocalVentFan,
    drawLocalWallPanel,
    drawLocalCrate,
    drawPadBase,
    drawCylinderAt,
  } = d;

  switch (b.defId) {
    case 'advanced_ore_extractor': {
      // 2x2 High-torque drill rig: 4 hydraulic outriggers, power chassis, drill-pipe rack, lattice derrick, rotary auger
      drawPadBase('#303942', '#526170');

      // 4 hydraulic corner stabilizer outriggers
      for (const [ou, ov] of [
        [-0.86, -0.84],
        [0.86, -0.84],
        [-0.86, 0.84],
        [0.86, 0.84],
      ]) {
        drawLocalBox(ou - 0.1, ov - 0.1, ou + 0.1, ov + 0.1, 0, 4.5, '#C49A57', '#8C6B3A', '#5E4725', 'metal');
      }

      // Main diesel-electric hydraulic power chassis + radiator fan
      const chassis = drawLocalBox(-0.8, -0.78, 0.18, 0.68, 0, 12.5, '#66788A', '#465462', '#313B45', 'metal', outline);
      drawLocalVentFan(-0.42, -0.22, 12.8, 3.6, '#35414B', '#C49A57');

      // Spare drill-pipe rack on back-right + ore surge hopper
      drawLocalBox(0.24, -0.72, 0.82, 0.08, 0, 8.5, '#C49A57', '#8C6B3A', '#664E29', 'metal');
      drawLocalPipe(
        [
          [0.34, -0.6, 9],
          [0.72, -0.6, 9],
        ],
        1.7,
        '#9BA6AF'
      );
      drawLocalPipe(
        [
          [0.34, -0.35, 9],
          [0.72, -0.35, 9],
        ],
        1.7,
        '#9BA6AF'
      );

      // Lattice drill derrick over front-right well
      const d0 = isoPt(0.16, 0.2, 0);
      const d1 = isoPt(0.76, 0.2, 0);
      const d2 = isoPt(0.76, 0.8, 0);
      const d3 = isoPt(0.16, 0.8, 0);
      const dTop = isoPt(0.46, 0.5, 34);
      const dMid = [
        isoPt(0.31, 0.35, 17),
        isoPt(0.61, 0.35, 17),
        isoPt(0.61, 0.65, 17),
        isoPt(0.31, 0.65, 17),
      ];
      ctx.strokeStyle = '#9BA6AF';
      ctx.lineWidth = Math.max(1.4, 2.0 * z);
      ctx.beginPath();
      for (const basePt of [d0, d1, d2, d3]) {
        ctx.moveTo(basePt.x, basePt.y);
        ctx.lineTo(dTop.x, dTop.y);
      }
      for (let i = 0; i < 4; i++) {
        ctx.moveTo(dMid[i].x, dMid[i].y);
        ctx.lineTo(dMid[(i + 1) % 4].x, dMid[(i + 1) % 4].y);
      }
      ctx.stroke();

      // Reciprocating rotary drill string & kelly drive
      const drillOffset = animRunning ? Math.abs(Math.sin(timeSec * 6.5)) * 5 * z : 2 * z;
      const dBase = isoPt(0.46, 0.5, 1.5);
      ctx.strokeStyle = '#C49A57';
      ctx.lineWidth = Math.max(2.3, 3.4 * z);
      ctx.beginPath();
      ctx.moveTo(dTop.x, dTop.y);
      ctx.lineTo(dBase.x, dBase.y + drillOffset * 0.35);
      ctx.stroke();

      if (running) {
        ctx.fillStyle = '#E5B756';
        ctx.beginPath();
        ctx.arc(chassis.t00.x + 4 * z, chassis.t00.y + 3 * z, 2.1 * z, 0, Math.PI * 2);
        ctx.fill();
      }
      return dTop.y - 8 * z;
    }

    case 'industrial_crusher': {
      // 2x2 Twin-rotor jaw crusher: steel maintenance stairs, flared feed hopper, counter-rotating crusher drums, discharge apron
      drawPadBase('#353B42', '#5B6573');
      const frame = drawLocalBox(-0.82, -0.78, 0.72, 0.78, 0, 14.5, '#727C8A', '#525963', '#393E46', 'metal', outline);

      // Side drive motor & flywheel housing
      drawLocalBox(0.68, -0.45, 0.88, 0.45, 0, 10, '#C49A57', '#8F6E3C', '#664E29', 'metal');
      // Access steps on left
      for (let s = 0; s < 3; s++) {
        drawLocalBox(-0.88, -0.62 + s * 0.16, -0.76, -0.44 + s * 0.16, s * 3.5, 3.5, '#9BA6AF', '#6D7782', '#4D555E', 'metal');
      }

      // Flared feed hopper on top
      drawLocalBox(-0.62, -0.62, 0.54, 0.62, 14.5, 7, '#8793A3', '#5E6875', '#444C57', 'metal');
      drawLocalBox(-0.46, -0.46, 0.38, 0.46, 21.5, 1.5, '#242E38', '#35414B', '#171D24', 'none');

      // Counter-rotating crusher jaw drums
      const rPhase = animRunning ? timeSec * 5.2 : 0.2;
      for (const uOff of [-0.2, 0.16]) {
        const rp = isoPt(uOff, 0, 21.5);
        ctx.save();
        ctx.translate(rp.x, rp.y);
        ctx.rotate(uOff < 0 ? rPhase : -rPhase);
        ctx.fillStyle = '#C49A57';
        ctx.fillRect(-3.6 * z, -2.2 * z, 7.2 * z, 4.4 * z);
        ctx.strokeStyle = '#101419';
        ctx.lineWidth = Math.max(0.8, 1 * z);
        ctx.strokeRect(-3.6 * z, -2.2 * z, 7.2 * z, 4.4 * z);
        ctx.restore();
      }

      // Dust extraction pipe & front crushed ore chute
      drawLocalPipe(
        [
          [-0.4, -0.62, 18],
          [-0.4, -0.82, 18],
          [-0.4, -0.82, 4],
        ],
        2.0,
        '#7D8894',
        '#B2BEC9'
      );
      return frame.topY - 12 * z;
    }

    case 'ore_separator': {
      // 3x2 Centrifugal density separator: slurry hall, overhead pipe bridge, 2 sorted cyclone drums, tailings chute
      drawPadBase('#2D3942', '#4D6170');
      const mainH = drawLocalBox(-1.28, -0.82, 0.24, 0.82, 0, 17, '#5B7485', '#3F525E', '#2D3C45', 'metal', outline);
      drawLocalBox(-1.12, -0.66, 0.08, 0.5, 17, 4, '#6F8B9E', '#4A606E', '#354652', 'metal');

      // Twin cyclone separator drums sorted back-to-front
      const drums = [
        { lu: 0.72, lv: -0.38, r: 9, ry: 5, h: 20, col: '#4E6B7D' },
        { lu: 0.72, lv: 0.42, r: 8.5, ry: 4.7, h: 17, col: '#455F70' },
      ]
        .map((c) => ({ ...c, depth: isoPt(c.lu, c.lv, 0).depth }))
        .sort((a, c) => a.depth - c.depth);
      let topY = mainH.topY - 8 * z;
      for (const dr of drums) {
        const pt = drawCylinderAt(dr.lu, dr.lv, 0, dr.r, dr.ry, dr.h, dr.col, '#86B88A', 4.5);
        topY = Math.min(topY, pt.y - (dr.h + 5) * z);
      }

      // Overhead slurry pipe bridge
      drawLocalPipe(
        [
          [-0.35, -0.35, 20],
          [0.72, -0.38, 22],
          [0.72, 0.42, 19],
        ],
        2.1,
        '#9BA6AF',
        '#DCE2E8'
      );

      // Slag/waste tailings chute on front-left
      drawLocalBox(-1.05, 0.56, -0.45, 0.88, 0, 6, '#5E6873', '#434B54', '#2E343B', 'metal');
      if (showParticles) {
        const pulse = (Math.sin((getRenderEffectsConfig().noFlashes ? 0 : timeSec) * 5) + 1) * 0.5;
        ctx.fillStyle = `rgba(134, 184, 138, ${0.5 + 0.5 * pulse})`;
        ctx.beginPath();
        ctx.arc(mainH.t11.x, mainH.t11.y - 3 * z, 2.6 * z, 0, Math.PI * 2);
        ctx.fill();
      }
      return topY;
    }

    case 'advanced_smelter': {
      // 3x3 Induction smelter: heavy thermal hall, twin blast cupolas, overhead ladle gantry, glowing crucible bay & slag chute
      drawPadBase('#362B27', '#5E4A43');
      const hall = drawLocalBox(-1.3, -1.3, 0.42, 1.05, 0, 20.5, '#755C54', '#4D3D38', '#382B27', 'metal', outline);
      // Thermal heat-shield fins along roof
      drawLocalBox(-1.14, -1.14, 0.22, 0.55, 20.5, 3.5, '#8F7168', '#5E4A43', '#42332E', 'metal');

      // Twin blast cupola stacks
      const stA = isoPt(-0.82, -0.82, 24);
      const stB = isoPt(-0.12, -0.82, 24);
      drawChimney(ctx, stA.x - 2 * z, stA.y, 4.6, 17, z, running, timeSec, b.x, '#4A3933');
      drawChimney(ctx, stB.x - 2 * z, stB.y, 4.6, 17, z, running, timeSec, b.y, '#4A3933');

      // Overhead molten ladle transfer rail on right bay
      drawLocalPipe(
        [
          [0.35, -1.05, 16],
          [0.88, -1.05, 16],
          [0.88, 1.05, 16],
          [0.35, 1.05, 16],
        ],
        2.0,
        '#C49A57',
        '#E5C27D'
      );

      // Molten induction crucible bay on front-right apron
      const cruc = isoPt(0.86, 0.42, 0);
      drawCylinderAt(0.86, 0.42, 0, 11.5, 6.2, 13, '#523F39', running ? '#E87E38' : '#3B2F2B');
      if (showParticles) {
        const glow = 0.55 + Math.sin(timeSec * 6) * 0.2;
        ctx.fillStyle = `rgba(240, 140, 62, ${glow})`;
        ctx.beginPath();
        ctx.ellipse(cruc.x, cruc.y - 13 * z, 8.2 * z, 4.2 * z, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Slag chute box
      drawLocalBox(0.55, 0.85, 1.15, 1.24, 0, 4.5, '#594A45', '#3D322E', '#29221F', 'metal');

      return Math.min(hall.topY, stA.y - 18 * z) - 6 * z;
    }

    case 'chemical_refinery': {
      // 3x3 Chemical Refinery: control block with catwalk + exhaust stack, 3 sorted cracking towers + pipe manifold + cooler fan
      drawPadBase('#293836', '#4B6964');
      const ctrl = drawLocalBox(-1.28, -1.28, -0.1, 0.35, 0, 18.5, '#55827A', '#3A5954', '#29403C', 'metal', outline);
      drawLocalBox(-1.12, -1.12, -0.28, 0.15, 18.5, 3.5, '#6B9E95', '#466B65', '#324D49', 'metal');
      drawLocalVentFan(-0.7, -0.5, 22.3, 3.8, '#35414B', '#7BE3D9');

      // 3 back-to-front sorted distillation columns
      const towers = [
        { lu: 0.56, lv: -0.82, r: 8.2, ry: 4.4, h: 25 },
        { lu: 0.9, lv: 0.05, r: 7.5, ry: 4.0, h: 22 },
        { lu: 0.36, lv: 0.82, r: 6.8, ry: 3.7, h: 18 },
      ]
        .map((t) => ({ ...t, depth: isoPt(t.lu, t.lv, 0).depth }))
        .sort((a, c) => a.depth - c.depth);
      let topY = ctrl.topY - 8 * z;
      for (const tw of towers) {
        const pt = drawCylinderAt(tw.lu, tw.lv, 0, tw.r, tw.ry, tw.h, '#476A64', running ? '#7BE3D9' : '#65857F', 3.2);
        topY = Math.min(topY, pt.y - (tw.h + 4) * z);
      }

      // Elevated overhead chemical manifold pipe bridge
      drawLocalPipe(
        [
          [-0.18, -0.5, 16],
          [0.56, -0.82, 20],
          [0.9, 0.05, 18],
          [0.36, 0.82, 15],
        ],
        2.0,
        '#7BE3D9',
        '#CCF7F3'
      );

      // Front reagent buffer tank
      drawLocalBox(-1.15, 0.55, -0.25, 1.18, 0, 8, '#4D736C', '#37544F', '#273B37', 'metal');
      return topY;
    }

    case 'crystal_processor': {
      // 3x3 Harmonic Crystal Processor: stepped dais, 4 corner laser emitter pylons, harmonic beams, glowing faceted prism
      drawPadBase('#24303B', '#465B70');

      let glowHex = '#6EE0D8';
      if (b.recipeId?.includes('xenocrystal')) glowHex = '#B16EE8';
      else if (b.recipeId?.includes('azurite')) glowHex = '#4BA3E3';
      else if (b.recipeId?.includes('voltarite')) glowHex = '#F2B84B';
      else if (b.recipeId?.includes('aurorite')) glowHex = '#7AD49B';

      // Stepped containment dais + inner focusing ring
      const base = drawLocalBox(-1.26, -1.26, 1.26, 1.26, 0, 9.5, '#4E6B87', '#364A5E', '#273545', 'metal', outline);
      drawLocalBox(-0.85, -0.85, 0.85, 0.85, 9.5, 3, '#3B5369', '#2A3B4C', '#1D2936', 'metal');

      const cCenter = isoPt(0, 0, 21);
      const pulseScale = animRunning ? 1 + Math.sin((getRenderEffectsConfig().noFlashes ? 0 : timeSec) * 4.5) * 0.14 : 0.9;

      // 4 angled harmonic emitter pylons + thin laser alignment beams converging on crystal
      const pylons = [
        [-0.95, -0.95],
        [0.95, -0.95],
        [-0.95, 0.95],
        [0.95, 0.95],
      ]
        .map(([pu, pv]) => ({ pu, pv, depth: isoPt(pu, pv, 9.5).depth }))
        .sort((a, c) => a.depth - c.depth);

      for (const py of pylons) {
        const pPt = isoPt(py.pu, py.pv, 9.5);
        const pTop = isoPt(py.pu * 0.72, py.pv * 0.72, 27);
        ctx.strokeStyle = '#7A93AD';
        ctx.lineWidth = Math.max(2.0, 3.0 * z);
        ctx.beginPath();
        ctx.moveTo(pPt.x, pPt.y);
        ctx.lineTo(pTop.x, pTop.y);
        ctx.stroke();

        if (showParticles) {
          ctx.save();
          ctx.globalAlpha = 0.55;
          ctx.strokeStyle = glowHex;
          ctx.lineWidth = Math.max(0.9, 1.3 * z);
          ctx.beginPath();
          ctx.moveTo(pTop.x, pTop.y);
          ctx.lineTo(cCenter.x, cCenter.y);
          ctx.stroke();
          ctx.restore();
        }
        ctx.fillStyle = glowHex;
        ctx.beginPath();
        ctx.arc(pTop.x, pTop.y, 2.3 * z, 0, Math.PI * 2);
        ctx.fill();
      }

      // Levitating harmonic crystal prism
      if (showParticles) {
        ctx.save();
        ctx.globalAlpha = 0.25 + Math.sin(timeSec * 4.5) * 0.1;
        ctx.fillStyle = glowHex;
        ctx.beginPath();
        ctx.ellipse(cCenter.x, cCenter.y, 15 * z * pulseScale, 9 * z * pulseScale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      const prismH = 13 * z * pulseScale;
      const prismW = 6.5 * z * pulseScale;
      drawLocalPoly(
        [
          { x: cCenter.x, y: cCenter.y - prismH },
          { x: cCenter.x + prismW, y: cCenter.y },
          { x: cCenter.x, y: cCenter.y + prismH * 0.45 },
          { x: cCenter.x - prismW, y: cCenter.y },
        ],
        glowHex,
        '#E5E9EC',
        1.0
      );

      return base.topY - 24 * z;
    }

    case 'electronic_fabricator': {
      // 3x3 Photolithography Cleanroom: glazed cleanroom bay, dual nitrogen tanks, stepper gantry & animated laser scan
      drawPadBase('#203130', '#416360');
      const cleanRoom = drawLocalBox(-1.26, -1.26, 0.72, 1.24, 0, 18, '#46736E', '#2F4D4A', '#223836', 'glass', outline);
      // Roof cleanroom HVAC & HEPA filter housings
      drawLocalBox(-1.02, -1.02, 0.12, 0.12, 18, 5, '#6C8F8B', '#4B6663', '#384D4A', 'metal');
      drawLocalVentFan(-0.45, -0.45, 23.2, 4.0, '#35414B', '#86B88A');

      // Dual ultra-pure nitrogen gas cylinders on right service apron
      const nA = drawCylinderAt(1.02, -0.58, 0, 5.8, 3.2, 19, '#5A788C', '#9CCAE8', 2.5);
      drawCylinderAt(1.02, 0.42, 0, 5.8, 3.2, 19, '#5A788C', '#9CCAE8', 2.5);

      // Stepper lithography wafer enclosure & animated laser trace
      drawLocalBox(-0.3, 0.25, 0.52, 1.05, 18, 4, '#242E38', '#35414B', '#1D252D', 'metal');
      if (showParticles) {
        const scan = ((timeSec * 1.8) % 1) * 1.5 - 0.75;
        const s0 = isoPt(-0.95, scan, 18.4);
        const s1 = isoPt(0.45, scan, 18.4);
        ctx.strokeStyle = '#86B88A';
        ctx.lineWidth = Math.max(1.5, 2.2 * z);
        ctx.beginPath();
        ctx.moveTo(s0.x, s0.y);
        ctx.lineTo(s1.x, s1.y);
        ctx.stroke();
      }
      return Math.min(cleanRoom.topY, nA.y - 21 * z) - 6 * z;
    }

    case 'alloy_foundry': {
      // 3x3 Arc-Forge Alloy Foundry: heavy metal bay, twin fume stacks, exposed front arc drum with 3 graphite electrodes, ingot yard
      drawPadBase('#343942', '#5F6878');
      const bay = drawLocalBox(-1.28, -1.28, 1.28, 0.42, 0, 19.5, '#737D8F', '#4F5663', '#3A404A', 'metal', outline);
      // Cooling radiator louver block on roof
      drawLocalBox(-0.85, -0.45, 0.85, 0.2, 19.5, 4, '#5A6473', '#3E4550', '#2B3038', 'metal');

      // Twin exhaust fume stacks
      const exA = isoPt(-0.72, -0.78, 19.5);
      const exB = isoPt(0.54, -0.78, 19.5);
      drawChimney(ctx, exA.x, exA.y, 4.2, 14, z, running, timeSec, b.x, '#464C57');
      drawChimney(ctx, exB.x, exB.y, 4.2, 14, z, running, timeSec, b.y, '#464C57');

      // Heavy Electric Arc Furnace vessel on front apron + 3 graphite electrodes
      const arcPt = drawCylinderAt(-0.1, 0.85, 0, 13.5, 7.2, 13, '#5B6370', running ? '#C49A57' : '#737D8F', 3);
      for (const eOff of [-0.28, -0.1, 0.08]) {
        drawLocalPipe(
          [
            [eOff, 0.85, 14],
            [eOff, 0.85, 22],
          ],
          2.0,
          '#242E38',
          '#687580'
        );
      }

      // Finished alloy ingot pallets on front-right
      drawLocalCrate(0.88, 0.86, 0, 0.3, 4.5, '#9BA6AF');
      return Math.min(bay.topY, arcPt.y - 22 * z, exA.y - 15 * z) - 4 * z;
    }

    case 'energy_cell_manufacturer': {
      // 3x3 Energy Cell Manufacturer: assembly hall, busbar gantry, dual HV capacitor towers, front test/charge rack
      drawPadBase('#27353E', '#4D6775');
      const plant = drawLocalBox(-1.26, -1.26, 0.6, 1.24, 0, 17.5, '#587E91', '#3B5663', '#2A3E47', 'metal', outline);
      drawLocalBox(-1.04, -1.04, 0.36, 0.45, 17.5, 4, '#6F98AD', '#4B6978', '#354B57', 'metal');

      // Twin HV capacitor towers on right apron sorted back-to-front
      const caps = [
        { lu: 0.96, lv: -0.58, topCol: running ? '#F2B84B' : '#7FA0B0' },
        { lu: 0.96, lv: 0.58, topCol: running ? '#6EE0D8' : '#7FA0B0' },
      ]
        .map((c) => ({ ...c, depth: isoPt(c.lu, c.lv, 0).depth }))
        .sort((a, c) => a.depth - c.depth);
      let topY = plant.topY - 8 * z;
      for (const cp of caps) {
        const pt = drawCylinderAt(cp.lu, cp.lv, 0, 7.2, 3.9, 23, '#3D5A69', cp.topCol);
        topY = Math.min(topY, pt.y - 25 * z);
      }

      // Overhead copper busbar connecting plant to capacitor banks
      drawLocalPipe(
        [
          [0.35, -0.58, 19],
          [0.96, -0.58, 23],
          [0.96, 0.58, 23],
        ],
        2.0,
        '#C49A57',
        '#E5C27D'
      );

      // Front charge-test rack
      drawLocalWallPanel(-0.85, 1.245, 0.25, 1.245, 3, 9, running ? '#86B88A' : '#35414B', '#171D24');
      return topY;
    }

    case 'quantum_assembly_plant': {
      // 4x4 Quantum Assembly Plant: cleanroom vault, 4 peripheral cryo pods, central dilution refrigerator dome & phase ring
      drawPadBase('#202B38', '#4A6382');
      const mainQ = drawLocalBox(-1.72, -1.72, 1.72, 1.72, 0, 14, '#466182', '#314359', '#222F40', 'metal', outline);
      drawLocalBox(-1.3, -1.3, 1.3, 1.3, 14, 4, '#5A79A1', '#3E5573', '#2B3B50', 'glass');

      // 4 corner cryogenic manifold pods sorted back-to-front
      const pods = [
        [-1.35, -1.35],
        [1.35, -1.35],
        [-1.35, 1.35],
        [1.35, 1.35],
      ]
        .map(([lu, lv]) => ({ lu, lv, depth: isoPt(lu, lv, 14).depth }))
        .sort((a, c) => a.depth - c.depth);
      for (const pd of pods) {
        drawCylinderAt(pd.lu, pd.lv, 14, 7.5, 4.0, 14, '#395270', running ? '#7BE3D9' : '#5D7794', 3);
      }

      // Central cryogenic dilution dome + concentric copper/cyan rings
      const qCtr = isoPt(0, 0, 18);
      const dome = drawCylinderAt(0, 0, 18, 17, 9.2, 16, '#3A5370', running ? '#8CE0F5' : '#65809E', 6);
      ctx.strokeStyle = running ? '#7BE3D9' : '#687580';
      ctx.lineWidth = Math.max(1.5, 2.2 * z);
      ctx.beginPath();
      ctx.ellipse(qCtr.x, qCtr.y - 12 * z, 22 * z, 10 * z, 0, 0, Math.PI * 2);
      ctx.stroke();

      return Math.min(mainQ.topY, dome.y - 24 * z) - 6 * z;
    }

    case 'robotics_assembly_plant': {
      // 4x4 Robotics Assembly Plant: twin-tier glass hall, open assembly deck with robot frame jig, dual articulated arms + sparks
      drawPadBase('#252F38', '#506478');
      const rHall = drawLocalBox(-1.72, -1.72, 1.72, 0.28, 0, 20, '#62798F', '#465666', '#333E4A', 'glass', outline);
      drawLocalBox(-1.45, -1.45, 1.45, 0.08, 20, 4.5, '#778FA6', '#516375', '#394654', 'metal');
      drawLocalVentFan(-0.85, -0.7, 24.8, 4.2, '#35414B', '#9BA6AF');
      drawLocalVentFan(0.85, -0.7, 24.8, 4.2, '#35414B', '#9BA6AF');

      // Open illuminated assembly floor on front half (+v)
      drawLocalBox(-1.66, 0.28, 1.66, 1.66, 0, 3, '#3F4B57', '#2D3640', '#1E252B', 'metal');
      // Robot chassis jig in center of assembly floor
      drawLocalBox(-0.28, 0.72, 0.28, 1.24, 3, 7, '#86B88A', '#5F8763', '#436146', 'metal');

      // Dual counter-sync articulated welding robot arms
      const drawArm = (lu: number, phaseOffset: number) => {
        const base = isoPt(lu, 0.98, 3);
        const swing = animRunning ? Math.sin(timeSec * 3.4 + phaseOffset) * 8.5 * z : (lu < 0 ? 3 : -3) * z;
        const jx = base.x + swing * 0.55;
        const jy = base.y - 18 * z;
        const tx = base.x + swing;
        const ty = base.y - 9 * z;
        ctx.strokeStyle = '#C49A57';
        ctx.lineWidth = Math.max(2.3, 3.4 * z);
        ctx.beginPath();
        ctx.moveTo(base.x, base.y);
        ctx.lineTo(jx, jy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.fillStyle = '#E5E9EC';
        ctx.beginPath();
        ctx.arc(jx, jy, 2.5 * z, 0, Math.PI * 2);
        ctx.fill();
        if (showParticles && !getRenderEffectsConfig().noFlashes && Math.sin(timeSec * 15 + phaseOffset) > 0.65) {
          ctx.fillStyle = '#F7D278';
          ctx.beginPath();
          ctx.arc(tx, ty, 2.1 * z, 0, Math.PI * 2);
          ctx.fill();
        }
      };
      drawArm(-0.92, 0);
      drawArm(0.92, Math.PI);

      return rHall.topY - 12 * z;
    }

    case 'fusion_core_factory': {
      // 4x4 Fusion Core Factory: armored deck, 4 corner power-injection transformers, copper toroidal magnet coils, violet plasma ring
      drawPadBase('#262336', '#544B73');
      const fBase = drawLocalBox(-1.74, -1.74, 1.74, 1.74, 0, 14.5, '#564E75', '#3D3752', '#2B273B', 'metal', outline);

      // 4 corner HV injector pods sorted back-to-front
      const injectors = [
        [-1.32, -1.32],
        [1.32, -1.32],
        [-1.32, 1.32],
        [1.32, 1.32],
      ]
        .map(([lu, lv]) => ({ lu, lv, depth: isoPt(lu, lv, 14.5).depth }))
        .sort((a, c) => a.depth - c.depth);
      for (const inj of injectors) {
        drawCylinderAt(inj.lu, inj.lv, 14.5, 7, 3.8, 12, '#4A4069', running ? '#C49A57' : '#766E94', 2);
      }

      // Central toroidal plasma containment ring + copper magnet yoke ribs
      const fCtr = isoPt(0, 0, 20);
      ctx.strokeStyle = running ? '#B16EE8' : '#686085';
      ctx.lineWidth = Math.max(3.8, 5.8 * z);
      ctx.beginPath();
      ctx.ellipse(fCtr.x, fCtr.y, 28 * z, 14 * z, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#C49A57';
      ctx.lineWidth = Math.max(1.4, 2.0 * z);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const rx = Math.cos(a) * 28 * z;
        const ry = Math.sin(a) * 14 * z;
        ctx.beginPath();
        ctx.moveTo(fCtr.x + rx * 0.78, fCtr.y + ry * 0.78 - 3 * z);
        ctx.lineTo(fCtr.x + rx * 1.08, fCtr.y + ry * 1.08 + 2 * z);
        ctx.stroke();
      }

      const core = drawCylinderAt(0, 0, 14.5, 10, 5.5, 20, '#433A61', running ? '#C48CF2' : '#766E94', 4.5);
      return Math.min(fBase.topY, core.y - 26 * z) - 6 * z;
    }

    case 'advanced_reactor_factory': {
      // 4x4 Apex Reactor Factory: heavy megastructure yard, spanning overhead gantry crane, twin heat exchangers, central pressure vessel
      drawPadBase('#1B292D', '#3D5C63');
      const mega = drawLocalBox(-1.76, -1.76, 1.76, 1.76, 0, 15.5, '#436970', '#2E494E', '#1F3236', 'metal', outline);

      // Back cooling towers + central reactor vessel sorted back-to-front
      const vessels = [
        { lu: -0.96, lv: -0.96, r: 11, ry: 5.8, h: 18, col: '#3B585E', top: '#86B88A', cone: 0 },
        { lu: 0.96, lv: -0.96, r: 11, ry: 5.8, h: 18, col: '#3B585E', top: '#86B88A', cone: 0 },
        { lu: 0, lv: 0.45, r: 14.5, ry: 7.8, h: 24, col: '#2C444A', top: running ? '#6EE0D8' : '#53767D', cone: 6 },
      ]
        .map((v) => ({ ...v, depth: isoPt(v.lu, v.lv, 15.5).depth }))
        .sort((a, c) => a.depth - c.depth);
      let topY = mega.topY - 12 * z;
      for (const vs of vessels) {
        const pt = drawCylinderAt(vs.lu, vs.lv, 15.5, vs.r, vs.ry, vs.h, vs.col, vs.top, vs.cone);
        topY = Math.min(topY, pt.y - (vs.h + vs.cone + 4) * z);
      }

      // Spanning heavy yellow overhead bridge crane straddling the reactor bay
      for (const luCol of [-1.42, 1.42]) {
        drawLocalPipe(
          [
            [luCol, -1.4, 15.5],
            [luCol, -1.4, 42],
            [luCol, 1.4, 42],
            [luCol, 1.4, 15.5],
          ],
          2.2,
          '#C49A57',
          '#E5C27D'
        );
      }
      const craneV = animRunning ? Math.sin(timeSec * 0.9) * 0.95 : 0.2;
      drawLocalPipe(
        [
          [-1.42, craneV, 42],
          [1.42, craneV, 42],
        ],
        2.4,
        '#C49A57',
        '#E5C27D'
      );

      // Pulsing plasma containment halo around central pressure vessel
      if (showParticles) {
        const coreCtr = isoPt(0, 0.45, 32);
        const pulse = 0.5 + Math.sin((getRenderEffectsConfig().noFlashes ? 0 : timeSec) * 4) * 0.25;
        ctx.strokeStyle = `rgba(110, 224, 216, ${pulse})`;
        ctx.lineWidth = Math.max(1.5, 2.2 * z);
        ctx.beginPath();
        ctx.ellipse(coreCtr.x, coreCtr.y, 18.5 * z, 9.2 * z, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      return topY;
    }

    default:
      return null;
  }
}
