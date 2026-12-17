export function MarketWorkBadge({ count, selected = false }: { count: number; selected?: boolean }) {
  return (
    <span
      aria-label={`${count} Market jobs or offers`}
      className={`grid min-w-5 place-items-center rounded-full px-1.5 py-0.5 text-[10px] font-black leading-none ${
        selected ? "bg-signal-foreground/15" : "bg-signal text-signal-foreground"
      }`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
