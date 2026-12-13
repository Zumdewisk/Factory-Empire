import React from 'react';
import { EXPANSION_MINERALS } from '../data/expansions';
import { ITEMS } from '../data/items';
import { ItemId } from '../types/game';

interface ItemIconProps {
  itemId: ItemId;
  size?: number;
  className?: string;
}

export const ItemIcon: React.FC<ItemIconProps> = ({ itemId, size = 24, className = '' }) => {
  const def = ITEMS[itemId];
  if (!def) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="none">
        <rect x="4" y="4" width="16" height="16" rx="2" fill="#242E38" stroke="#35414B" strokeWidth="1.5" />
      </svg>
    );
  }

  const col = def.color;
  const acc = def.accentColor;

  // Check if item belongs to an expansion mineral for glow metadata
  let mineralGlow: string | undefined;
  for (const m of Object.values(EXPANSION_MINERALS)) {
    if (
      m.oreItemId === itemId ||
      m.fragmentsItemId === itemId ||
      m.concentrateItemId === itemId ||
      m.refinedItemId === itemId
    ) {
      mineralGlow = m.glowColor;
      break;
    }
  }

  // Final high-tech products
  if (itemId === 'quantum_processor') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="none">
        <rect x="3" y="3" width="18" height="18" rx="2" fill="#17242D" stroke={acc} strokeWidth="1.5" />
        <rect x="7" y="7" width="10" height="10" rx="1" fill={col} stroke="#E5E9EC" strokeWidth="1" />
        <rect x="10" y="10" width="4" height="4" fill={acc} />
        <path d="M8 3V5M12 3V5M16 3V5M8 19V21M12 19V21M16 19V21M3 8H5M3 12H5M3 16H5M19 8H21M19 12H21M19 16H21" stroke={acc} strokeWidth="1.4" />
      </svg>
    );
  }

  if (itemId === 'fusion_core') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="none">
        <circle cx="12" cy="12" r="9" fill="#1D2230" stroke={col} strokeWidth="1.6" />
        <circle cx="12" cy="12" r="5.8" stroke={acc} strokeWidth="1.4" strokeDasharray="3 2" />
        <polygon points="12,7 16,12 12,17 8,12" fill={acc} stroke="#E5E9EC" strokeWidth="0.9" />
      </svg>
    );
  }

  if (itemId === 'industrial_robot') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="none">
        <rect x="6" y="17" width="12" height="4" rx="1" fill="#46505C" stroke="#9BA6AF" strokeWidth="1.2" />
        <path d="M10 17L7 10L13 5L18 9" stroke={col} strokeWidth="2.4" strokeLinecap="square" />
        <circle cx="7" cy="10" r="2" fill={acc} stroke="#101419" strokeWidth="1" />
        <circle cx="13" cy="5" r="2" fill={acc} stroke="#101419" strokeWidth="1" />
        <path d="M17 7L20 6M17 11L20 12" stroke="#E5E9EC" strokeWidth="1.4" />
      </svg>
    );
  }

  if (itemId === 'advanced_reactor' || def.shape === 'reactor') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="none">
        <polygon points="12,2 20,7 20,17 12,22 4,17 4,7" fill="#1B262C" stroke={acc} strokeWidth="1.5" />
        <polygon points="12,6 16.5,9 16.5,15 12,18 7.5,15 7.5,9" fill={col} stroke="#E5E9EC" strokeWidth="1" />
        <circle cx="12" cy="12" r="2.6" fill={acc} />
      </svg>
    );
  }

  switch (def.shape) {
    case 'ore_chunk':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="none">
          <polygon points="6,18 4,10 10,4 18,6 20,14 14,19" fill={col} stroke="#101419" strokeWidth="1.4" />
          <polygon points="10,4 18,6 14,12 7,10" fill={acc} opacity="0.88" />
          <polygon points="14,12 20,14 14,19 9,15" fill={col} opacity="0.7" />
        </svg>
      );

    case 'dust':
      // Crushed fragments / concentrate crystal dust
      if (itemId.endsWith('_concentrate')) {
        return (
          <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="none">
            <rect x="4" y="13" width="16" height="7" rx="1.5" fill="#242E38" stroke="#35414B" strokeWidth="1.2" />
            <polygon points="6,13 12,5 18,13" fill={col} stroke={acc} strokeWidth="1.2" />
            <polygon points="9,13 12,7 15,13" fill={acc} />
          </svg>
        );
      }
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="none">
          <polygon points="5,15 8,8 12,13" fill={col} stroke="#101419" strokeWidth="1" />
          <polygon points="11,17 15,9 19,16" fill={acc} stroke="#101419" strokeWidth="1" />
          <polygon points="8,18 12,12 15,18" fill={col} stroke="#101419" strokeWidth="1" />
        </svg>
      );

    case 'crystal':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="none">
          {mineralGlow && <circle cx="12" cy="12" r="9" fill={mineralGlow} opacity="0.16" />}
          <polygon points="12,2.5 18,9 15.5,20.5 8.5,20.5 6,9" fill={col} stroke={acc} strokeWidth="1.3" />
          <polygon points="12,2.5 15,9.5 12,19.5 9,9.5" fill={acc} opacity="0.85" />
          <line x1="6" y1="9" x2="18" y2="9" stroke="#E5E9EC" strokeWidth="0.7" opacity="0.5" />
        </svg>
      );

    case 'ingot':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="none">
          <polygon points="4,15 7,8 17,8 20,15 16,18 8,18" fill={col} stroke="#101419" strokeWidth="1.3" />
          <polygon points="7,8 17,8 15,13 9,13" fill={acc} />
          <line x1="8" y1="10.5" x2="14" y2="10.5" stroke="#E5E9EC" strokeWidth="0.9" opacity="0.6" />
        </svg>
      );

    case 'bottle':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="none">
          <rect x="9" y="3" width="6" height="3" fill="#687580" stroke="#101419" strokeWidth="1" />
          <path d="M10 6V9L5 18C4.5 19 5.2 20.5 6.4 20.5H17.6C18.8 20.5 19.5 19 19 18L14 9V6H10Z" fill="#1D252D" stroke="#9BA6AF" strokeWidth="1.2" />
          <path d="M6.8 14.5L5.4 17.8C5.1 18.6 5.6 19.5 6.5 19.5H17.5C18.4 19.5 18.9 18.6 18.6 17.8L17.2 14.5H6.8Z" fill={col} />
          <line x1="8" y1="16.5" x2="16" y2="16.5" stroke={acc} strokeWidth="1.2" />
        </svg>
      );

    case 'cell':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="none">
          <rect x="6" y="5" width="12" height="16" rx="1.5" fill="#1D252D" stroke={acc} strokeWidth="1.4" />
          <rect x="9" y="2.5" width="6" height="2.5" fill="#9BA6AF" />
          <rect x="8.5" y="8" width="7" height="10" fill={col} />
          <path d="M12.5 9.5L10.5 13H13.5L11.5 16.5" stroke="#E5E9EC" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'gear':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="none">
          <rect x="4" y="4" width="16" height="16" rx="1.5" fill={col} stroke={acc} strokeWidth="1.3" />
          <circle cx="12" cy="12" r="4" fill="#101419" stroke={acc} strokeWidth="1.3" />
          <path d="M4 9H7M4 15H7M17 9H20M17 15H20" stroke={acc} strokeWidth="1.4" />
        </svg>
      );

    case 'log':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="none">
          <rect x="3" y="8" width="16" height="8" rx="3" fill={col} stroke="#101419" strokeWidth="1.3" />
          <circle cx="18" cy="12" r="3.5" fill={acc} stroke="#101419" strokeWidth="1.2" />
        </svg>
      );

    case 'sack':
    case 'bread':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="none">
          <ellipse cx="12" cy="13" rx="7" ry="6" fill={col} stroke="#101419" strokeWidth="1.3" />
          <ellipse cx="11" cy="11.5" rx="4" ry="2.2" fill={acc} opacity="0.6" />
        </svg>
      );

    default:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="none">
          <polygon points="12,3 20,7.5 20,16.5 12,21 4,16.5 4,7.5" fill={col} stroke="#101419" strokeWidth="1.3" />
          <polygon points="12,3 20,7.5 12,12 4,7.5" fill={acc} />
        </svg>
      );
  }
};
