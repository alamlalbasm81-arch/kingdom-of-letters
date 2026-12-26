import React from 'react';
import { buildConnectedRuns } from '../utils/arabic';

interface HighlightedArabicWordProps {
  word: string;
  matchChars: string[];
  highlightColor?: string;
  className?: string;
}

/** Renders a vocalized Arabic word highlighting target letter glyphs without breaking cursive connections. */
export const HighlightedArabicWord: React.FC<HighlightedArabicWordProps> = ({
  word,
  matchChars,
  highlightColor = '#D97706',
  className = '',
}) => {
  const runs = buildConnectedRuns(word, matchChars);
  return (
    <span dir="rtl" className={`arabic-reading ${className}`}>
      {runs.map((run) =>
        run.isTarget ? (
          <span
            key={run.key}
            style={{ color: highlightColor }}
            className="font-extrabold"
          >
            {run.text}
          </span>
        ) : (
          <React.Fragment key={run.key}>{run.text}</React.Fragment>
        ),
      )}
    </span>
  );
};
