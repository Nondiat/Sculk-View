import React from 'react';

interface PlayerHeadIconProps {
  color: string;
  hairColor: string;
  size?: number;
  className?: string;
}

/**
 * Crisp 8x8 Minecraft-style player head icon tinted with player's identity colors.
 */
export const PlayerHeadIcon: React.FC<PlayerHeadIconProps> = ({
  color,
  hairColor,
  size = 16,
  className = '',
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 8 8"
      shapeRendering="crispEdges"
      className={`rounded-[2px] border border-[#05090E] shadow-[0_1px_4px_rgba(0,0,0,0.85)] ${className}`}
    >
      {/* Face base */}
      <rect x="0" y="0" width="8" height="8" fill={color} />
      {/* Hair / helmet top */}
      <rect x="0" y="0" width="8" height="2" fill={hairColor} />
      <rect x="0" y="2" width="1" height="2" fill={hairColor} />
      <rect x="7" y="2" width="1" height="2" fill={hairColor} />
      {/* Eyes */}
      <rect x="1" y="4" width="1" height="1" fill="#F8FAFC" />
      <rect x="2" y="4" width="1" height="1" fill="#0F172A" />
      <rect x="5" y="4" width="1" height="1" fill="#0F172A" />
      <rect x="6" y="4" width="1" height="1" fill="#F8FAFC" />
      {/* Subtle mouth / chin */}
      <rect x="3" y="6" width="2" height="1" fill="rgba(15, 23, 42, 0.55)" />
    </svg>
  );
};
