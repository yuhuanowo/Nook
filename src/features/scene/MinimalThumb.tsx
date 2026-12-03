/** Preview tile for the minimal backdrop: charcoal, two contour rings, a tiny clock. */
export function MinimalThumb() {
  return (
    <span className="nook-face font-clock-sono relative grid aspect-video place-items-center overflow-hidden bg-[rgb(20_20_20)] text-[22px]">
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 160 90" aria-hidden>
        {[10, 18, 26, 34].map((r) => (
          <ellipse key={r} cx={8} cy={20} rx={r * 1.3} ry={r} fill="none" stroke="rgb(255 255 255 / .12)" />
        ))}
      </svg>
      <span className="relative">
        <span className="nook-hours">21</span>:30
      </span>
    </span>
  );
}
