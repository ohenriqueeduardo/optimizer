import React from 'react';

interface HqTechLogoProps {
  compact?: boolean;
  height?: number;
}

export function HqTechLogo({ compact = false, height = 34 }: HqTechLogoProps) {
  const viewBox = compact ? '0 0 82 72' : '0 0 218 72';

  return (
    <svg
      viewBox={viewBox}
      height={height}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="HQ Tech"
      className="shrink-0"
    >
      {/* Q in Silver (#B6B6B8) intertwined behind/around H */}
      <path
        d="M52 22C63 23 71 32 71 43.5C71 55.5 61.5 64 49 64C37.5 64 29 56 29 45.5H39C39 51 43 55 49 55C55.5 55 60.5 50 60.5 43.5C60.5 37 56.5 32.5 50.5 31.5L52 22Z"
        fill="#B6B6B8"
      />
      <path d="M53 50L64 65H74.5L62.5 48.5L53 50Z" fill="#B6B6B8" />

      {/* Slanted H in Electric Cyan (#00E1FF) */}
      <path d="M18 10H29.5L23.5 34H41.5L47.5 10H59L47 58H35.5L40 42.5H22L17.5 58H6L18 10Z" fill="#00E1FF" />

      {!compact && (
        <text
          x="84"
          y="46"
          fill="#B6B6B8"
          fontFamily="'Space Grotesk', 'Inter', sans-serif"
          fontWeight="600"
          fontSize="30"
          letterSpacing="3.5"
        >
          TECH
        </text>
      )}
    </svg>
  );
}
