export function KalviumLogo() {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[3px]"
        style={{ background: 'var(--ps-gradient-skills)' }}
      >
        <svg
          viewBox="0 0 36 36"
          className="h-4.5 w-4.5 text-white"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            d="M8.5 6.5H13.5V16.4L22.8 6.5H28.6L18.4 17.3L29.2 29.5H23.1L13.5 18.7V29.5H8.5V6.5Z"
            fill="currentColor"
          />
        </svg>
      </div>
      <span
        className="text-[17px] font-bold tracking-tight leading-none"
        style={{ color: 'var(--ps-text-high)' }}
      >
        kalvium
      </span>
    </div>
  );
}
