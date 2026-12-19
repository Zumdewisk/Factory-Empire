import React from 'react';
import { BookOpen, CheckCircle2, Trophy } from 'lucide-react';
import {
  getMissionDesc,
  getMissionTitle,
  getObjectiveDesc,
} from '../i18n/gameContent';
import { useI18n } from '../i18n/translations';
import { GameState } from '../types/game';

interface MissionsViewProps {
  state: GameState;
  onReplayTutorial: () => void;
}

export const MissionsView: React.FC<MissionsViewProps> = ({ state, onReplayTutorial }) => {
  const { lang, t } = useI18n();
  return (
    <div className="h-full w-full overflow-y-auto bg-base p-5 md:p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
          <div>
            <div className="font-mono-num text-[11px] uppercase tracking-wider text-dim">
              {t('missKicker')}
            </div>
            <h1 className="font-stencil text-xl font-bold tracking-wider uppercase text-signal mt-0.5">
              {t('missCampaignTitle')}
            </h1>
          </div>
          <button
            onClick={onReplayTutorial}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-raised hover:bg-hovered border border-line text-xs font-medium text-ice cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-signal" />
            {t('replayTutorial')}
          </button>
        </div>


        <div className="space-y-3">
          {state.missions.map((m, idx) => {
            const isActive = state.mode === 'campaign' && idx === state.activeMissionIndex;
            return (
              <div
                key={m.id}
                className={`rounded-lg border p-4 space-y-2.5 ${
                  m.completed
                    ? 'bg-deck border-success'
                    : isActive
                    ? 'bg-panel border-signal'
                    : 'bg-deck/70 border-line opacity-75'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {m.completed && <CheckCircle2 className="w-4 h-4 text-success" />}
                    <h3 className="font-tech font-semibold text-sm text-ice">
                      {t('directive')} {m.number}: {getMissionTitle(m, lang)}
                    </h3>
                  </div>
                  <span className="text-xs font-mono-num text-signal">
                    +${m.rewardMoney} · +{m.rewardRP} RP
                  </span>
                </div>
                <p className="text-xs text-mist">{getMissionDesc(m, lang)}</p>
                <div className="space-y-1 pt-1 border-t border-line/60">
                  {m.objectives.map((o) => (
                    <div key={o.id} className="flex items-center justify-between text-xs">
                      <span className={o.completed ? 'line-through text-dim' : 'text-ice'}>
                        — {getObjectiveDesc(o.id, o.description, lang)}
                      </span>
                      <span className="font-mono-num text-mist">
                        {Math.min(o.currentQty, o.targetQty)}/{o.targetQty}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
