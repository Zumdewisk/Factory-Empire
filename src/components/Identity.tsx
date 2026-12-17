export function Emblem() {
  return (
    <svg viewBox="0 0 42 42" className="emblem" aria-hidden="true">
      <path fill="currentColor" d="M21 0 40 11v20L21 42 2 31V11Z" />
      <path fill="var(--color-ink)" d="M8 28V18l8 4v-7l8 4 1-10h5l2 19-11 6z" />
      <path fill="currentColor" d="m12 24 7 3.5v3L12 27zm11 3.5 6-3v3l-6 3z" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <div className="wordmark">
      <Emblem />
      <span>
        Factory <b>Empire</b>
      </span>
    </div>
  );
}
