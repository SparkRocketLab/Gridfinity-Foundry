/** Isometric open-bin brand mark. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 64 64"
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="
          M32 4 L56 16 L56 40 L32 52 L8 40 L8 16 Z
          M32 10.5 L15.5 18.5 L32 26.5 L48.5 18.5 Z
          M14 22 L32 31 L50 22 L50 37 L32 46 L14 37 Z
          M24 34 L40 34 L40 43.5 L32 47.5 L24 43.5 Z
        "
      />
      <path d="M10 48 L32 59 L54 48 L50.5 46 L32 55 L13.5 46 Z" />
      <path d="M12 49.5 H17 V52.7 H12 Z M47 49.5 H52 V52.7 H47 Z" />
    </svg>
  );
}
