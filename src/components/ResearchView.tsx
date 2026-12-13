import React, { useMemo, useState } from 'react';
import { Check, Lock } from 'lucide-react';
import { TECH_MAP, TECHNOLOGIES } from '../data/technologies';
import { getBuildingName, getEraName, getTechDesc, getTechName } from '../i18n/gameContent';
import { useI18n } from '../i18n/translations';
import { AppLanguage, GameState, TechDef } from '../types/game';

interface ResearchViewProps {
  state: GameState;
  onSelectTech: (techId: string) => void;
}

const ERAS_TECHS = [1, 2, 3, 4, 5, 6, 7, 8].map((era) => ({
  era,
  nodes: TECHNOLOGIES.filter((tech) => tech.era === era),
}));

interface TechNodeButtonProps {
  tech: TechDef;
  lang: AppLanguage;
  unlocked: boolean;
  prereqsMet: boolean;
  isActive: boolean;
  isSelected: boolean;
  activeRPFloor: number;
  unlockedLabel: string;
  onInspect: (tech: TechDef) => void;
}

const TechNodeButton = React.memo<TechNodeButtonProps>(
  ({
    tech,
    lang,
    unlocked,
    prereqsMet,
    isActive,
    isSelected,
    activeRPFloor,
    unlockedLabel,
    onInspect,
  }) => (
    <button
      onClick={() => onInspect(tech)}
      className={`w-full text-left p-2.5 rounded-sm border transition-colors cursor-pointer ${
        isSelected ? 'ring-1 ring-[#86B88A]' : ''
      } ${
        unlocked
          ? 'bg-[#1D252D] border-[#78A987]'
          : isActive
          ? 'bg-[#242E38] border-[#C49A57]'
          : prereqsMet
          ? 'bg-[#1D252D] border-[#35414B] hover:border-[#86B88A]'
          : 'bg-[#101419] border-[#35414B]/60 opacity-60'
      }`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="text-xs font-medium text-[#E5E9EC] truncate">
          {getTechName(tech.id, lang)}
        </span>
        {unlocked ? (
          <Check className="w-3.5 h-3.5 text-[#78A987] shrink-0" />
        ) : !prereqsMet ? (
          <Lock className="w-3 h-3 text-[#687580] shrink-0" />
        ) : null}
      </div>
      <div className="text-[11px] font-mono-num text-[#9BA6AF] mt-1">
        {unlocked
          ? unlockedLabel
          : isActive
          ? `${activeRPFloor}/${tech.costRP} RP`
          : `${tech.costRP} RP`}
      </div>
    </button>
  )
);

export const ResearchView: React.FC<ResearchViewProps> = ({ state, onSelectTech }) => {
  const { lang, t } = useI18n();
  const [inspected, setInspected] = useState<TechDef>(
    (state.activeTechId && TECH_MAP[state.activeTechId]) || TECHNOLOGIES[0]
  );

  const unlockAllTech = state.sandboxOptions.unlockAllTech;
  const unlockedCount = state.unlockedTechs.length;
  const unlockedSet = useMemo(
    () => new Set(state.unlockedTechs),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [unlockedCount]
  );
  const rpFloor = Math.floor(state.researchPoints);
  const unlockedLabel = t('unlocked');

  return (
    <div className="h-full w-full flex flex-col bg-[#101419] overflow-hidden">
      {/* Header */}
      <div className="px-6 py-4 border-b border-[#35414B] bg-[#171D24] flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div>
          <div className="font-mono-num text-[11px] uppercase tracking-wider text-[#687580]">
            {t('resKicker')}
          </div>
          <h1 className="font-tech text-xl font-semibold text-[#E5E9EC] mt-0.5">
            {t('resTitle')}
          </h1>
        </div>
        <div className="flex items-center gap-5 text-xs font-mono-num">
          <span className="text-[#9BA6AF]">
            {t('availableRP')}:{' '}
            <span className="text-[#86B88A] font-semibold">{rpFloor} RP</span>
          </span>
          <span className="text-[#9BA6AF]">
            {t('generation')}:{' '}
            <span className="text-[#E5E9EC]">+{state.researchRatePerMin}/min</span>
          </span>
        </div>
      </div>

      {/* Body: 8 Era Columns + Detail Inspector */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        <div className="flex-1 overflow-x-auto overflow-y-auto p-5">
          <div className="flex gap-3 min-w-max">
            {ERAS_TECHS.map(({ era, nodes }) => (
              <div
                key={era}
                className="w-56 bg-[#171D24] border border-[#35414B] rounded-sm p-3 flex flex-col gap-2.5 shrink-0"
              >
                <div className="border-b border-[#35414B] pb-2">
                  <div className="text-[10px] font-mono-num text-[#C49A57] uppercase">
                    Era 0{era}
                  </div>
                  <div className="font-tech font-semibold text-xs text-[#E5E9EC] mt-0.5">
                    {getEraName(era, lang)}
                  </div>
                </div>
                <div className="space-y-1.5">
                  {nodes.map((tech) => {
                    const unlocked = unlockAllTech || unlockedSet.has(tech.id);
                    const prereqsMet =
                      unlockAllTech || tech.prerequisites.every((p) => unlockedSet.has(p));
                    const isActive = state.activeTechId === tech.id;
                    const isSelected = inspected.id === tech.id;

                    return (
                      <TechNodeButton
                        key={tech.id}
                        tech={tech}
                        lang={lang}
                        unlocked={unlocked}
                        prereqsMet={prereqsMet}
                        isActive={isActive}
                        isSelected={isSelected}
                        activeRPFloor={isActive ? rpFloor : 0}
                        unlockedLabel={unlockedLabel}
                        onInspect={setInspected}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Selected Node Technical Spec */}
        <aside className="w-full lg:w-80 border-t lg:border-t-0 lg:border-l border-[#35414B] bg-[#171D24] p-5 flex flex-col justify-between gap-4 shrink-0 overflow-y-auto">
          <div className="space-y-4">
            <div className="border-b border-[#35414B] pb-3">
              <div className="text-[11px] font-mono-num text-[#C49A57] uppercase">
                Era 0{inspected.era} · {getEraName(inspected.era, lang)}
              </div>
              <h2 className="font-tech text-base font-semibold text-[#E5E9EC] mt-1">
                {getTechName(inspected.id, lang)}
              </h2>
              <p className="text-xs text-[#9BA6AF] mt-1.5 leading-relaxed">
                {getTechDesc(inspected.id, lang)}
              </p>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="text-[#9BA6AF] font-medium">{t('prerequisites')}</div>
              {inspected.prerequisites.length === 0 ? (
                <div className="text-[#687580]">{t('noneRequired')}</div>
              ) : (
                <div className="space-y-1">
                  {inspected.prerequisites.map((pid) => {
                    const ok = unlockedSet.has(pid);
                    return (
                      <div
                        key={pid}
                        className={`flex items-center gap-1.5 ${
                          ok ? 'text-[#78A987]' : 'text-[#C49A57]'
                        }`}
                      >
                        <span>— {getTechName(pid, lang)}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {inspected.unlocksBuildings.length > 0 && (
              <div className="space-y-1.5 text-xs border-t border-[#35414B] pt-3">
                <div className="text-[#9BA6AF] font-medium">{t('unlockedFacilities')}</div>
                <div className="space-y-1 text-[#E5E9EC]">
                  {inspected.unlocksBuildings.map((bid) => (
                    <div key={bid}>— {getBuildingName(bid, lang)}</div>
                  ))}
                </div>
              </div>
            )}

            {(inspected.id === 'frontier_extraction' || inspected.unlocksRecipes.length > 0) && (
              <div className="space-y-1.5 text-xs border-t border-[#35414B] pt-3">
                {inspected.id === 'frontier_extraction' && (
                  <div className="text-[#86B88A]">— {t('unlocksExpansionAccess')}</div>
                )}
                {inspected.unlocksRecipes.length > 0 && (
                  <div className="text-[#9BA6AF] font-mono-num text-[11px]">
                    {t('unlockedRecipesCount')}:{' '}
                    <span className="text-[#E5E9EC]">{inspected.unlocksRecipes.length}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[#35414B]">
            {unlockedSet.has(inspected.id) || unlockAllTech ? (
              <div className="w-full py-2 text-center rounded-sm bg-[#1D252D] border border-[#78A987] text-xs font-mono-num text-[#78A987]">
                {t('techUnlocked')}
              </div>
            ) : (
              <button
                onClick={() => onSelectTech(inspected.id)}
                disabled={!inspected.prerequisites.every((p) => unlockedSet.has(p))}
                className="w-full py-2.5 rounded-sm bg-[#86B88A] hover:bg-[#78A987] disabled:bg-[#242E38] disabled:text-[#687580] text-[#101419] font-semibold text-xs transition-colors cursor-pointer"
              >
                {state.activeTechId === inspected.id
                  ? t('researchInProgress')
                  : `${t('beginResearch')} (${inspected.costRP} RP)`}
              </button>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
