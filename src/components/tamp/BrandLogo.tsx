type BrandLogoProps = {
  className?: string;
  compact?: boolean;
  priority?: boolean;
  darkSurface?: boolean;
};

/** Primary TAMP brand lockup. */
export function BrandLogo({
  className = "",
  compact = false,
  priority = false,
  darkSurface = false,
}: BrandLogoProps) {
  return (
    <span
      className={`relative inline-flex shrink-0 items-center ${
        compact ? "size-11 justify-center overflow-hidden" : "h-12"
      } ${darkSurface ? "brand-logo-dark-surface" : ""} ${className}`}
    >
      <img
        src="/tamp-logo-transparent.webp"
        alt="TAMP"
        decoding="async"
        className={`brand-logo-base block max-w-none object-contain ${compact ? "h-auto w-full object-contain" : "h-full w-auto"}`}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
      />

    </span>
  );
}
