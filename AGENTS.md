# Expanding the game world

Keep waterways continuous across plot and region boundaries, regardless of purchase order. When adding another layer of land, continue rivers from the existing banks using the same starter-relative coordinates and seed. Let lakes taper into natural shorelines across boundaries. Preserve buildings, transport networks and remaining mineral quantities in existing saves.

Use `src/engine/waterways.ts` and extend `tests/waterways.test.ts` for any new layout. Verify both local migration and the versioned cloud terrain baseline before changing world generation.
