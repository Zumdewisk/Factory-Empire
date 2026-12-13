import React from 'react';
import { ArrowDown, ArrowUp, BookOpen, BriefcaseBusiness, CheckCircle2, Trophy } from 'lucide-react';
import { BUILDINGS } from '../data/buildings';
import {
  getBuildingName,
  getChallengeMeta,
  getMissionDesc,
  getMissionTitle,
  getObjectiveDesc,
} from '../i18n/gameContent';
import { useI18n } from '../i18n/translations';
import { getJobPriorityOrder } from '../engine/simulation';
import { GameState } from '../types/game';

interface MissionsViewProps {
  state: GameState;
  onReplayTutorial: () => void;
  onChangeJobPriority: (order: string[]) => void;
}

export const MissionsView: React.FC<MissionsViewProps> = ({
  state,
  onReplayTutorial,
  onChangeJobPriority,
}) => {
  const { lang, t } = useI18n();
  const jobCounts = new Map<string, { assigned: number; required: number }>();
  for (const building of Object.values(state.buildings)) {
    const def = BUILDINGS[building.defId];
    if (!def || building.constructionProgress < 1 || def.workersRequired <= 0) continue;

    const counts = jobCounts.get(building.defId) || { assigned: 0, required: 0 };
    counts.assigned += Math.max(
      0,
      Math.min(def.workersRequired, Math.floor(building.assignedWorkers || 0))
    );
    counts.required += def.workersRequired;
    jobCounts.set(building.defId, counts);
  }
  const jobOrder = getJobPriorityOrder(state, [...jobCounts.keys()]);

  const moveJob = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= jobOrder.length) return;
    const nextOrder = [...jobOrder];
    [nextOrder[index], nextOrder[nextIndex]] = [nextOrder[nextIndex], nextOrder[index]];
    onChangeJobPriority(nextOrder);
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-[#101419] p-5 md:p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#35414B] pb-4">
          <div>
            <div className="font-mono-num text-[11px] uppercase tracking-wider text-[#687580]">
              {t('missKicker')}
            </div>
            <h1 className="font-tech text-xl font-semibold text-[#E5E9EC] mt-0.5">
              {state.mode === 'challenge'
                ? t('missChallengeTitle')
                : state.mode === 'sandbox'
                ? t('missSandboxTitle')
                : t('missCampaignTitle')}
            </h1>
          </div>
          <button
            onClick={onReplayTutorial}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-[#242E38] hover:bg-[#35414B] border border-[#35414B] text-xs font-medium text-[#E5E9EC] cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#C49A57]" />
            {t('replayTutorial')}
          </button>
        </div>

        <section className="bg-[#1D252D] border border-[#35414B] rounded-sm p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <BriefcaseBusiness className="w-4 h-4 mt-0.5 text-[#C49A57]" />
            <div>
              <h2 className="font-tech text-base font-semibold text-[#E5E9EC]">
                {t('jobPriorityTitle')}
              </h2>
              <p className="text-xs text-[#9BA6AF] mt-1">{t('jobPriorityDescription')}</p>
            </div>
          </div>
          {jobOrder.length > 0 ? (
            <div className="divide-y divide-[#35414B] border-y border-[#35414B]">
              {jobOrder.map((defId, index) => {
                const counts = jobCounts.get(defId)!;
                return (
                  <div key={defId} className="flex items-center gap-3 py-2.5">
                    <span className="w-6 text-center font-mono-num text-xs text-[#687580]">
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1 text-sm text-[#E5E9EC]">
                      {getBuildingName(defId, lang)}
                    </span>
                    <span className="min-w-[4rem] text-right font-mono-num text-sm text-[#C49A57]">
                      {counts.assigned}/{counts.required}
                    </span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        aria-label={`${t('moveJobUp')}: ${getBuildingName(defId, lang)}`}
                        title={t('moveJobUp')}
                        disabled={index === 0}
                        onClick={() => moveJob(index, -1)}
                        className="p-1 rounded-sm border border-[#35414B] text-[#9BA6AF] hover:bg-[#35414B] hover:text-[#E5E9EC] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`${t('moveJobDown')}: ${getBuildingName(defId, lang)}`}
                        title={t('moveJobDown')}
                        disabled={index === jobOrder.length - 1}
                        onClick={() => moveJob(index, 1)}
                        className="p-1 rounded-sm border border-[#35414B] text-[#9BA6AF] hover:bg-[#35414B] hover:text-[#E5E9EC] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="border-y border-[#35414B] py-3 text-xs text-[#687580]">
              {t('noPrioritizableJobs')}
            </p>
          )}
        </section>

        {state.activeChallenge && (() => {
          const chMeta = getChallengeMeta(state.activeChallenge.def, lang);
          return (
            <div className="bg-[#1D252D] border border-[#C49A57] rounded-sm p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-[#C49A57]" />
                  <h2 className="font-tech text-base font-semibold text-[#E5E9EC]">
                    {chMeta.title}
                  </h2>
                </div>
                <span className="font-mono-num text-xs text-[#C49A57]">
                  {state.activeChallenge.completed
                    ? `${lang === 'sv' ? 'KLAR · POÄNG' : 'COMPLETED · SCORE'} ${state.activeChallenge.score}`
                    : state.activeChallenge.failed
                    ? lang === 'sv'
                      ? 'TIDEN UTE'
                      : 'TIME EXPIRED'
                    : `${lang === 'sv' ? 'TID' : 'ELAPSED'} ${Math.floor(state.activeChallenge.elapsedSec)}s`}
                </span>
              </div>
              <p className="text-xs text-[#9BA6AF]">{chMeta.description}</p>
              <div className="space-y-1.5 pt-2 border-t border-[#35414B]">
                {state.activeChallenge.def.objectives.map((o) => (
                  <div key={o.id} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-[#E5E9EC]">
                      {o.completed ? (
                        <CheckCircle2 className="w-4 h-4 text-[#78A987]" />
                      ) : (
                        <span className="w-2 h-2 bg-[#C49A57]" />
                      )}
                      {getObjectiveDesc(o.id, o.description, lang)}
                    </span>
                    <span className="font-mono-num text-[#9BA6AF]">
                      {Math.min(o.currentQty, o.targetQty)}/{o.targetQty}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        <div className="space-y-3">
          {state.missions.map((m, idx) => {
            const isActive = state.mode === 'campaign' && idx === state.activeMissionIndex;
            return (
              <div
                key={m.id}
                className={`rounded-sm border p-4 space-y-2.5 ${
                  m.completed
                    ? 'bg-[#171D24] border-[#78A987]'
                    : isActive
                    ? 'bg-[#1D252D] border-[#C49A57]'
                    : 'bg-[#171D24]/70 border-[#35414B] opacity-75'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {m.completed && <CheckCircle2 className="w-4 h-4 text-[#78A987]" />}
                    <h3 className="font-tech font-semibold text-sm text-[#E5E9EC]">
                      {t('directive')} {m.number}: {getMissionTitle(m, lang)}
                    </h3>
                  </div>
                  <span className="text-xs font-mono-num text-[#C49A57]">
                    +${m.rewardMoney} · +{m.rewardRP} RP
                  </span>
                </div>
                <p className="text-xs text-[#9BA6AF]">{getMissionDesc(m, lang)}</p>
                <div className="space-y-1 pt-1 border-t border-[#35414B]">
                  {m.objectives.map((o) => (
                    <div key={o.id} className="flex items-center justify-between text-xs">
                      <span className={o.completed ? 'line-through text-[#687580]' : 'text-[#E5E9EC]'}>
                        — {getObjectiveDesc(o.id, o.description, lang)}
                      </span>
                      <span className="font-mono-num text-[#9BA6AF]">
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
