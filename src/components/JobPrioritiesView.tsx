import React from 'react';
import { ArrowDown, ArrowUp, BriefcaseBusiness } from 'lucide-react';
import { BUILDINGS } from '../data/buildings';
import { getBuildingName } from '../i18n/gameContent';
import { useI18n } from '../i18n/translations';
import { getJobPriorityOrder } from '../engine/simulation';
import { COURIER_JOB_ID, getCourierJobCapacity } from '../engine/workforce';
import { GameState } from '../types/game';

interface JobPrioritiesViewProps {
  state: GameState;
  onChangeJobPriority: (order: string[]) => void;
}

export const JobPrioritiesView: React.FC<JobPrioritiesViewProps> = ({
  state,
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
  const courierCapacity = getCourierJobCapacity(state.population.total);
  jobCounts.set(COURIER_JOB_ID, {
    assigned: Math.max(0, Math.min(courierCapacity, Math.floor(state.population.courierWorkers || 0))),
    required: courierCapacity,
  });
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
        <div className="border-b border-[#35414B] pb-4">
          <div className="font-mono-num text-[11px] uppercase tracking-wider text-[#687580]">
            {t('missKicker')}
          </div>
          <h1 className="font-tech text-xl font-semibold text-[#E5E9EC] mt-0.5">
            {t('jobPriorityTitle')}
          </h1>
        </div>

        <section className="bg-[#1D252D] border border-[#35414B] rounded-sm p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <BriefcaseBusiness className="w-4 h-4 mt-0.5 text-[#C49A57]" />
            <p className="text-xs text-[#9BA6AF]">{t('jobPriorityDescription')}</p>
          </div>
          {jobOrder.length > 0 ? (
            <div className="divide-y divide-[#35414B] border-y border-[#35414B]">
              {jobOrder.map((defId, index) => {
                const counts = jobCounts.get(defId)!;
                const name =
                  defId === COURIER_JOB_ID ? t('courierJobName') : getBuildingName(defId, lang);
                return (
                  <div key={defId} className="flex items-center gap-3 py-2.5">
                    <span className="w-6 text-center font-mono-num text-xs text-[#687580]">
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1 text-sm text-[#E5E9EC]">{name}</span>
                    <span className="min-w-[4rem] text-right font-mono-num text-sm text-[#C49A57]">
                      {counts.assigned}/{counts.required}
                    </span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        aria-label={`${t('moveJobUp')}: ${name}`}
                        title={t('moveJobUp')}
                        disabled={index === 0}
                        onClick={() => moveJob(index, -1)}
                        className="p-1 rounded-sm border border-[#35414B] text-[#9BA6AF] hover:bg-[#35414B] hover:text-[#E5E9EC] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`${t('moveJobDown')}: ${name}`}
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
      </div>
    </div>
  );
};
