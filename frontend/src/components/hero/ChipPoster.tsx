/** Static stand-in for the 3D scene: mobile, reduced motion, no WebGL, and while the 3D chunk + GLB are loading. */
export function ChipPoster({ className = "", float = true }: { className?: string; float?: boolean }) {
  return (
    <img
      src={`${import.meta.env.BASE_URL}chip-poster.webp`} width={1400} height={601} decoding="async" {...{ fetchpriority: "high" }}
      alt="Edge-AI system-on-module with its heat sink lifted above the SoC, heat-spreader frame, memory and board connector"
      className={`select-none object-contain drop-shadow-[0_28px_28px_rgba(0,0,0,0.22)] ${float ? "poster-float" : ""} ${className}`} draggable={false}
    />
  );
}
