import React from "react";

interface BoardCellOverlayProps {
  isRadarTarget: boolean;
  isRedRadar: boolean;
}

export const BoardCellOverlay: React.FC<BoardCellOverlayProps> = ({
  isRadarTarget,
  isRedRadar,
}) => {
  return (
    <div className="absolute inset-0 rounded-md sm:rounded-xl pointer-events-none z-30 overflow-hidden">
      <div
        className={`absolute inset-0 rounded-md sm:rounded-xl mix-blend-screen transition-opacity duration-300 ${
          isRadarTarget
            ? isRedRadar
              ? "bg-rose-500/15 shadow-[inset_0_0_15px_rgba(239,68,68,0.25)]"
              : "bg-blue-500/15 shadow-[inset_0_0_15px_rgba(59,130,246,0.25)]"
            : isRedRadar
              ? "bg-rose-500/10"
              : "bg-blue-500/10"
        }`}
      />

      <svg className="absolute inset-0 w-full h-full pointer-events-none">
        <rect
          x="1.5"
          y="1.5"
          width="calc(100% - 3px)"
          height="calc(100% - 3px)"
          rx="9"
          fill="none"
          stroke={isRedRadar ? "rgb(var(--neo-accent-danger))" : "rgb(var(--neo-accent-primary))"}
          strokeWidth="2"
          strokeLinecap="round"
          className="radar-marching-stroke"
          style={{
            filter: `drop-shadow(0 0 4px ${isRedRadar ? "rgba(239,68,68,0.7)" : "rgba(59,130,246,0.7)"})`,
          }}
        />
      </svg>

      {isRadarTarget && (
        <div
          data-testid="radar-target-marker"
          className={`absolute top-1 right-1 w-3 h-3 rounded-full bg-background-main/90 border flex items-center justify-center z-30 ${
            isRedRadar
              ? "border-rose-400 shadow-[0_0_8px_rgba(225,29,72,0.85)]"
              : "border-blue-400 shadow-[0_0_8px_rgba(37,99,235,0.85)]"
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isRedRadar ? "bg-rose-400" : "bg-blue-400"
            }`}
          />
        </div>
      )}
    </div>
  );
};
