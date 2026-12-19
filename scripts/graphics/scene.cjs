module.exports = async function scene(kind) {
  const { createNewGameState } = await import('/src/engine/simulation.ts');
  const { BUILDINGS } = await import('/src/data/buildings.ts');
  const { renderWorld } = await import('/src/engine/renderer.ts');
  const s = createNewGameState({
    mode: 'campaign',
    mapSize: 'small',
    seed: 'IRONVALLEY',
    difficulty: 'balanced',
    abundance: 'standard',
    startingMoney: 30000,
    initialSpeed: 1,
    startingEra: 1,
    enableTutorial: false,
    sandboxOptions: {
      instantBuild: true,
      unlockAllTech: true,
      unlimitedMoney: false,
      unlimitedStorage: false,
    },
  });
  const ref = s.buildings.b_1;
  function add(id, x, y, level = 1, dir = 0, cargo) {
    const d = BUILDINGS[id],
      key = 'b_' + s.nextEntityNum++,
      b = (s.buildings[key] = {
        ...ref,
        id: key,
        defId: id,
        x: x + 48,
        y: y + 48,
        rotation: dir,
        level,
        craftProgress: 0.46,
        status: 'running',
        storageInventory: {},
        beltItems: cargo
          ? [
              {
                id: key + 'a',
                itemId: cargo,
                progress: ((x + 11) * 0.19) % 1,
                laneOffset: 0,
                createdAtTick: 1,
              },
            ]
          : [],
      });
    for (let i = 0; i < d.width; i++)
      for (let j = 0; j < d.height; j++) s.tiles[(b.y + j) * s.width + b.x + i].buildingId = key;
  }
  if (kind != 'valley') {
    s.buildings = {};
    s.terrainRevision = 3;
    const size = kind === 'stress' ? 44 : 10;
    for (const t of s.tiles)
      if (Math.abs(t.x - 48) <= size && Math.abs(t.y - 48) <= size)
        Object.assign(t, {
          biome: 'grassland',
          elevation: 3,
          buildingId: null,
          deposit: undefined,
          depositAmount: 0,
        });
    if (kind === 'stress') {
      for (let y = -30; y < 30; y += 3) {
        for (let x = -30; x < 30; x += 3)
          add(
            [
              'steel_furnace',
              'tool_workshop',
              'iron_smelter',
              'sawmill',
              'furniture_factory',
              'chemical_plant',
              'machinery_factory',
            ][((y + x + 60) / 3) % 7],
            x,
            y,
            (((x + 30) / 3) % 5) + 1
          );
        for (let x = -30; x < 30; x++) add('conveyor_belt', x, y + 2, 1, 1, 'planks');
      }
    } else if (kind === 'levels') {
      for (let i = 0; i < 5; i++) add('machinery_factory', 3 * i - 7, 5 - 3 * i, i + 1);
    } else {
      const lines = [
        ['iron_mine', 'iron_smelter', 'steel_furnace', 'large_warehouse'],
        ['coal_mine', 'furnace', 'machinery_factory', 'small_warehouse'],
        ['copper_mine', 'electronics_factory', 'tool_workshop', 'distribution_center'],
        ['woodcutter', 'sawmill', 'furniture_factory', 'large_warehouse'],
      ];
      for (let j = 0; j < 4; j++) {
        let y = 4 * j - 7;
        lines[j].forEach((id, i) => {
          const x = i * 5 - 8;
          add(id, x, y, 1 + ((i + j) % 5));
          if (i !== 3)
            for (let k = x + BUILDINGS[id].width; k < x + 5; k++)
              add(
                'conveyor_belt',
                k,
                y + 1,
                1,
                1,
                [
                  ['iron_ore', 'iron_ingot', 'steel'],
                  ['coal', 'iron_ingot', 'tools'],
                  ['copper_ore', 'electronics', 'tools'],
                  ['logs', 'planks', 'furniture'],
                ][j][i]
              );
        });
        for (let x = -9; x < 10; x++) add('road', x, y + 3);
      }
      for (let y = -7; y < 9; y++) if ((y + 8) % 4) add('road', -9, y);
    }
  }
  const input = {
    hoveredTile: null,
    activeBuildDefId: null,
    buildRotation: 1,
    selectedBuildingId: null,
    overlayMode: 'none',
    showGridLines: kind === 'valley',
    showBottlenecks: true,
    graphicsQuality: 'balanced',
  };
  const cam = {
    x: 48,
    y: 48,
    zoom: { valley: 1.12, stress: 0.62, plant: 1.8, levels: 1.32 }[kind],
    rotation: 0,
  };
  const cv = document.createElement('canvas');
  cv.width = 1280;
  cv.height = 720;
  document.body.replaceChildren(cv);
  document.body.style = 'margin:0';
  const ctx = cv.getContext('2d', { alpha: false });
  window.draw = (t) => {
    s.simTimeSec = t;
    ctx.save();
    renderWorld(ctx, s, cam, input, 1280, 720, t);
    ctx.restore();
  };
  window.game = { s, input, cam, ctx };
  window.draw(2.5);
  return Object.keys(s.buildings).length;
};
