import { Lightbulb } from 'lucide-react';
import type { Topic } from '../types';
import type { SuggestionResult } from '../utils/suggestions';
import { LevelBadge } from './Badges';

interface Props {
  result: SuggestionResult;
  nextTopic: Topic | undefined;
  onPick: (questionId: string) => void;
  onSwitchTopic: (topicId: string) => void;
}

export function SuggestionsPanel({ result, nextTopic, onPick, onSwitchTopic }: Props) {
  const { suggestions, ability, switchCue } = result;
  if (suggestions.length === 0 && !switchCue) return null;

  return (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 dark:border-indigo-900 dark:bg-indigo-950/30">
      <div className="flex items-center gap-1.5 text-sm font-semibold">
        <Lightbulb className="h-4 w-4 text-indigo-500" />
        Suggested next
        {ability !== null && (
          <span className="ml-auto text-xs font-normal text-slate-500 dark:text-slate-400">
            Topic level {ability.toFixed(1)} / 5
          </span>
        )}
      </div>

      {switchCue && (
        <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
          {switchCue}{' '}
          {nextTopic && (
            <button
              type="button"
              onClick={() => onSwitchTopic(nextTopic.id)}
              className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Switch to {nextTopic.name}
            </button>
          )}
        </p>
      )}

      <ul className="mt-2 space-y-1.5">
        {suggestions.map(({ question, reasons }) => (
          <li key={question.id}>
            <button
              type="button"
              onClick={() => onPick(question.id)}
              className="w-full rounded-lg border border-slate-200 bg-white p-2 text-left text-sm hover:border-indigo-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-600"
            >
              <span className="flex items-center gap-2">
                <LevelBadge level={question.level} />
                <span className="truncate">{question.text}</span>
              </span>
              <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">
                {reasons.join(' · ')}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
