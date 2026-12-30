export function LottaLogo({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const iconClass =
    size === "lg" ? "h-12 w-12 rounded-2xl" : size === "sm" ? "h-8 w-8 rounded-xl" : "h-10 w-10 rounded-xl";
  const textClass =
    size === "lg" ? "text-3xl tracking-tight" : size === "sm" ? "text-lg tracking-tight" : "text-xl tracking-tight";

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`${iconClass} flex items-center justify-center bg-gradient-to-br from-teal-500 to-teal-700 text-white shadow-sm shadow-teal-700/20`}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={size === "lg" ? "h-6 w-6" : size === "sm" ? "h-4 w-4" : "h-5 w-5"}
          aria-hidden="true"
        >
          <path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          <path d="M9 10h.01" />
          <path d="M12 10h.01" />
          <path d="M15 10h.01" />
        </svg>
      </div>
      <span className={`${textClass} font-extrabold text-teal-900`}>CHAT</span>
    </div>
  );
}
