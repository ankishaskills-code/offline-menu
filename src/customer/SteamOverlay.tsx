/**
 * Light steam rising over a dish photo (the 3D viewer has its own particle steam).
 * Soft radial gradients moved with transform/opacity only, so the GPU does the work
 * and budget tablets stay smooth. Turned off when the device asks for reduced motion.
 */
export function SteamOverlay({ level }: { level: number }) {
  const count = level >= 3 ? 7 : level === 2 ? 5 : 3
  return (
    <div className="steam pointer-events-none absolute inset-x-0 bottom-[35%] top-0 overflow-hidden" aria-hidden data-testid="steam-overlay">
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className="steam-wisp"
          style={{
            left: `${32 + ((i * 37) % 36)}%`,
            animationDelay: `${(i * 0.9) % 4.5}s`,
            animationDuration: `${4.2 + (i % 3) * 0.8}s`,
            opacity: 0,
          }}
        />
      ))}
    </div>
  )
}
