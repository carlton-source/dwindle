// Dwindle's mark: one banknote from the sheet, its serial block printed in numbering-machine red. The same drawing as
// the favicon (src/app/icon.svg), without the ink square, so it sits on the ink bar and on paper alike.

export function LogoMark({ className = "h-[1.125rem] w-7" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 28 18" className={`shrink-0 ${className}`}>
      <rect x="0.5" y="0.5" width="27" height="17" rx="1.5" fill="#E8EEEA" stroke="#0F2A24" strokeOpacity="0.55" />
      <rect x="2.75" y="2.75" width="22.5" height="12.5" fill="none" stroke="#0F2A24" strokeOpacity="0.45" />
      <rect x="15.5" y="9.5" width="7.5" height="3.75" fill="#C8102E" />
    </svg>
  );
}

/** The lockup: mark and name, the name in the engraved display face. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark />
      <span className="display text-[1.375rem] leading-none tracking-[-0.005em]">Dwindle</span>
    </span>
  );
}
