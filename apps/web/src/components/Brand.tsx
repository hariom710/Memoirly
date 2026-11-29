export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="Memoirly">
      <rect width="32" height="32" rx="9" fill="var(--color-brand)" />
      <path
        d="M8 23V9l8 9 8-9v14"
        fill="none"
        stroke="white"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <BrandMark size={compact ? 26 : 32} />
      <span className="text-xl font-semibold tracking-tight">memoirly</span>
    </div>
  );
}
