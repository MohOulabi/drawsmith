'use client';

// Your app's own light and dark switch does this already. These two
// buttons stand in for it: they put the class `dark` on <html>, or take
// it off.
function setMode(mode: 'light' | 'dark') {
  const html = document.documentElement;
  html.classList.toggle('dark', mode === 'dark');
  html.classList.toggle('light', mode === 'light');
}

export function ModeButtons() {
  return (
    <>
      <button type='button' onClick={() => setMode('light')}>
        Light
      </button>
      <button type='button' onClick={() => setMode('dark')}>
        Dark
      </button>
    </>
  );
}
