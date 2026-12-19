import { seaText } from '../i18n/seaText';
import {gate} from '../engine/maritime';
import {sites} from '../data/maritime';
import {Anchor,Ship,Layers,Gem} from 'lucide-react';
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

const ERAS_TECHS = Array.from(new Set(TECHNOLOGIES.map(t=>t.era))).map((era) => ({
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
      className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
        isSelected ? 'ring-1 ring-signal' : ''
      } ${
        unlocked
          ? 'bg-panel border-success'
          : isActive
          ? 'bg-raised border-signal'
          : prereqsMet
          ? 'bg-panel border-line hover:border-signal'
          : 'bg-base border-line/50 opacity-60'
      }`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="text-xs font-medium text-ice truncate">
          {getTechName(tech.id, lang)}
        </span>
        {unlocked ? (
          <Check className="w-3.5 h-3.5 text-success shrink-0" />
        ) : !prereqsMet ? (
          <Lock className="w-3 h-3 text-dim shrink-0" />
        ) : null}
      </div>
      <div className="text-[11px] font-mono-num text-mist mt-1">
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
    <div className="h-full w-full flex flex-col bg-base overflow-hidden">
      {/* Header */}
      <div className="px-6 py-4 border-b border-line bg-deck flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div>
          <div className="font-mono-num text-[11px] uppercase tracking-wider text-dim">
            {t('resKicker')}
          </div>
          <h1 className="font-stencil text-xl font-bold tracking-wider uppercase text-signal mt-0.5">
            {t('resTitle')}
          </h1>
        </div>
        <div className="flex items-center gap-5 text-xs font-mono-num">
          <span className="text-mist">
            {t('availableRP')}:{' '}
            <span className="text-success font-semibold">{rpFloor} RP</span>
          </span>
          <span className="text-mist">
            {t('generation')}:{' '}
            <span className="text-ice">+{state.researchRatePerMin}/min</span>
          </span>
        </div>
      </div>

      {/* Body: Era Columns + Detail Inspector */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        <div className="flex-1 overflow-x-auto overflow-y-auto p-5">
          <div className="flex gap-3 min-w-max">
            {ERAS_TECHS.map(({ era, nodes }) => (
              <div
                key={era}
                className="w-56 bg-deck border border-line rounded-lg p-3 flex flex-col gap-2.5 shrink-0"
              >
                <div className="border-b border-line pb-2">
                  <div className="text-[10px] font-mono-num text-signal uppercase">
                    Era {String(era).padStart(2,'0')} {era>=9 && React.createElement([Anchor,Ship,Layers,Gem][era-9],{size:15,className:'inline'})}
                  </div>
                  <div className="font-tech font-semibold text-xs text-ice mt-0.5">
                    {getEraName(era, lang)}
                  </div>
                </div>
                <div className="space-y-1.5">
                  {nodes.map((tech) => {
                    const unlocked = unlockAllTech || unlockedSet.has(tech.id);
                    const prereqsMet =
                      unlockAllTech || (!gate(state,tech.id) && tech.prerequisites.every((p) => unlockedSet.has(p)));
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
        <aside className="w-full lg:w-80 border-t lg:border-t-0 lg:border-l border-line bg-deck p-5 flex flex-col justify-between gap-4 shrink-0 overflow-y-auto">
          <div className="space-y-4">
            <div className="border-b border-line pb-3">
              <div className="text-[11px] font-mono-num text-signal uppercase">
                Era {String(inspected.era).padStart(2,'0')} · {getEraName(inspected.era, lang)}
              </div>
              <h2 className="font-tech text-base font-semibold text-ice mt-1">
                {getTechName(inspected.id, lang)}
              </h2>
              <p className="text-xs text-mist mt-1.5 leading-relaxed">
                {getTechDesc(inspected.id, lang)}
                {!unlockedSet.has(inspected.id) && <strong className="block text-signal">{seaText(gate(state,inspected.id), lang)}</strong>}
                {inspected.era>=9 && <span className="block mt-2">{Object.keys(sites).filter(k=>sites[k].tech===inspected.id).map(k => getBuildingName(k,lang)).join(' · ')}</span>}
              </p>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="text-mist font-medium">{t('prerequisites')}</div>
              {inspected.prerequisites.length === 0 ? (
                <div className="text-dim">{t('noneRequired')}</div>
              ) : (
                <div className="space-y-1">
                  {inspected.prerequisites.map((pid) => {
                    const ok = unlockedSet.has(pid);
                    return (
                      <div
                        key={pid}
                        className={`flex items-center gap-1.5 ${
                          ok ? 'text-success' : 'text-signal'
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
              <div className="space-y-1.5 text-xs border-t border-line pt-3">
                <div className="text-mist font-medium">{t('unlockedFacilities')}</div>
                <div className="space-y-1 text-ice">
                  {inspected.unlocksBuildings.map((bid) => (
                    <div key={bid}>— {getBuildingName(bid, lang)}</div>
                  ))}
                </div>
              </div>
            )}

            {(inspected.id === 'frontier_extraction' || inspected.unlocksRecipes.length > 0) && (
              <div className="space-y-1.5 text-xs border-t border-line pt-3">
                {inspected.id === 'frontier_extraction' && (
                  <div className="text-success">— {t('unlocksExpansionAccess')}</div>
                )}
                {inspected.unlocksRecipes.length > 0 && (
                  <div className="text-mist font-mono-num text-[11px]">
                    {t('unlockedRecipesCount')}:{' '}
                    <span className="text-ice">{inspected.unlocksRecipes.length}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-line">
            {unlockedSet.has(inspected.id) || unlockAllTech ? (
              <div className="w-full py-2 text-center rounded-lg bg-panel border border-success text-xs font-mono-num text-success">
                {t('techUnlocked')}
              </div>
            ) : (
              <button
                onClick={() => onSelectTech(inspected.id)}
                disabled={!!gate(state,inspected.id)||!inspected.prerequisites.every((p) => unlockedSet.has(p))}
                className="w-full py-2.5 rounded-lg bg-signal hover:bg-signal disabled:bg-raised disabled:text-dim text-ink font-bold text-xs transition-colors cursor-pointer"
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
