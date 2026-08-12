export function Logo({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <img
      src="/logo-mark.png"
      alt="XVL logo"
      className={`${className} select-none object-contain`}
      draggable={false}
    />
  );
}

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <Logo className={compact ? 'h-7 w-7' : 'h-8 w-8'} />
      <span className={`font-display font-extrabold tracking-[0.18em] text-ink ${compact ? 'text-base' : 'text-lg'}`}>
        XVL
      </span>
    </div>
  );
}
