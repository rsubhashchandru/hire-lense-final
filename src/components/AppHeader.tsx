import { ArrowLeft, Moon, Sun } from 'lucide-react';

interface AppHeaderProps {
  backLabel?: string;
  onBack?: () => void;
  title: string;
  brandTitle?: string;
  darkMode: boolean;
  onToggleTheme: () => void;
  rightAction?: React.ReactNode;
}

export function AppHeader({
  backLabel,
  onBack,
  title,
  brandTitle,
  darkMode,
  onToggleTheme,
  rightAction,
}: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-30 bg-light-surface/95 dark:bg-dark-surface/95 backdrop-blur-xs border-b border-light-outline-variant dark:border-dark-outline-variant">
      <div className="max-w-7xl mx-auto px-4 lg:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {backLabel && onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary dark:focus-visible:outline-dark-primary"
            >
              <ArrowLeft className="w-[18px] h-[18px]" aria-hidden="true" />
              <span className="font-body text-[14px] leading-[20px] font-semibold tracking-[0.1px]">
                {backLabel}
              </span>
            </button>
          ) : (
            <span className="font-headline text-[18px] font-bold tracking-tight text-light-on-surface dark:text-dark-on-surface whitespace-nowrap shrink-0">
              {brandTitle ?? 'HireLens'}
            </span>
          )}
          <span className="font-body text-[16px] leading-[24px] font-semibold hidden sm:inline truncate">
            {title}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {rightAction}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="w-10 h-10 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary dark:focus-visible:outline-dark-primary"
          >
            {darkMode ? (
              <Sun className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Moon className="w-5 h-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
