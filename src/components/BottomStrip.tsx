import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Info,
  Target,
  X,
} from 'lucide-react';
import { TUTORIAL_STEP_SPECS, TutorialLocateKind } from '../engine/tutorial';
import { getChallengeMeta, getMissionTitle, getObjectiveDesc } from '../i18n/gameContent';
import { useI18n } from '../i18n/translations';
import { GameState } from '../types/game';

interface BottomStripProps {
  state: GameState;
  collapsed?: boolean;
  tutorialStepCompleted?: boolean;
  onToggleCollapse?: () => void;
  onAdvanceTutorial: () => void;
  onDismissTutorial: () => void;
  onLocateTutorial?: (kind: TutorialLocateKind) => void;
  onOpenQuests: () => void;
  onJumpTo: (x: number, y: number) => void;
}

export const BottomStrip: React.FC<BottomStripProps> = ({
  state,
  collapsed: controlledCollapsed,
  tutorialStepCompleted = false,
  onToggleCollapse,
  onAdvanceTutorial,
  onDismissTutorial,
  onLocateTutorial,
  onOpenQuests,
  onJumpTo,
}) => {
  const { lang, t } = useI18n();
  const [localCollapsed, setLocalCollapsed] = useState(false);
  const collapsed = controlledCollapsed ?? localCollapsed;
  const toggleCollapsed = onToggleCollapse ?? (() => setLocalCollapsed((c) => !c));

  const mission =
    state.mode === 'campaign' ? state.missions[state.activeMissionIndex] : null;
  const challenge = state.mode === 'challenge' ? state.activeChallenge : null;
  const tut = !state.tutorialDismissed ? TUTORIAL_STEP_SPECS[state.tutorialStep] || null : null;
  const latestAlert = state.alerts[0] || null;

  if (!tut && !mission && !challenge && !latestAlert) {
    return null;
  }

  if (collapsed) {
    return (
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 pointer-events-auto">
        <button
          onClick={toggleCollapsed}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-[#1D252D] border border-[#35414B] hover:border-[#86B88A] text-xs font-medium text-[#E5E9EC] cursor-pointer"
        >
          <Target className="w-3.5 h-3.5 text-[#C49A57]" />
          {t('hudStripCollapsed')}
          <ChevronUp className="w-3.5 h-3.5 text-[#9BA6AF]" />
        </button>
      </div>
    );
  }

  const totalSteps = TUTORIAL_STEP_SPECS.length;
  const stepNum = Math.min(totalSteps, state.tutorialStep + 1);
  const progressPct = (stepNum / totalSteps) * 100;
  const alreadyRewarded = tut
    ? Boolean(state.tutorialRewardedSteps?.includes(tut.id))
    : false;
  const isFinalStep = state.tutorialStep >= totalSteps - 1;

  return (
    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-1.5 px-2 max-w-[calc(100vw-1rem)] pointer-events-none">
      <button
        onClick={toggleCollapsed}
        title={t('collapseBottomStrip')}
        className="pointer-events-auto flex items-center gap-1 px-2.5 py-0.5 rounded-sm bg-[#171D24] border border-[#35414B] hover:border-[#86B88A] text-[10px] text-[#9BA6AF] hover:text-[#E5E9EC] cursor-pointer"
      >
        <ChevronDown className="w-3 h-3" />
        {t('collapseBottomStrip')}
      </button>

      <div className="flex flex-wrap items-end justify-center gap-3 max-w-full">
        {/* Interactive Contextual Guide */}
        {tut && (
          <div
            className={`pointer-events-auto bg-[#1D252D] border rounded-sm w-[23rem] max-w-full overflow-hidden transition-colors ${
              tutorialStepCompleted ? 'border-[#78A987]' : 'border-[#C49A57]'
            }`}
          >
            {/* Top Progress Hairline */}
            <div className="h-1 w-full bg-[#101419]">
              <div
                className={`h-full transition-all duration-200 ${
                  tutorialStepCompleted ? 'bg-[#78A987]' : 'bg-[#C49A57]'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="p-3">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div
                  className={`flex items-center gap-1.5 text-xs font-semibold min-w-0 ${
                    tutorialStepCompleted ? 'text-[#78A987]' : 'text-[#C49A57]'
                  }`}
                >
                  {tutorialStepCompleted ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">{t(tut.titleKey)}</span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono-num text-[11px] text-[#9BA6AF]">
                    {String(stepNum).padStart(2, '0')}/{totalSteps}
                  </span>
                  <span className="text-[#35414B]" aria-hidden="true">
                    ·
                  </span>
                  <span
                    className={`font-mono-num text-[11px] font-medium ${
                      tutorialStepCompleted || alreadyRewarded
                        ? 'text-[#78A987]'
                        : 'text-[#C49A57]'
                    }`}
                  >
                    {alreadyRewarded && !tutorialStepCompleted
                      ? t('tutClaimed')
                      : `+$${tut.rewardCoins}`}
                  </span>
                  <button
                    onClick={onDismissTutorial}
                    className="text-[#9BA6AF] hover:text-[#E5E9EC] cursor-pointer ml-0.5"
                    title={t('skipTutorial')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <p className="text-xs text-[#E5E9EC] leading-relaxed">{t(tut.bodyKey)}</p>

              <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-[#35414B]">
                <span
                  className={`text-[11px] leading-snug ${
                    tutorialStepCompleted ? 'text-[#78A987] font-medium' : 'text-[#9BA6AF]'
                  }`}
                >
                  {tutorialStepCompleted
                    ? `${t('tutCompleted')} (+$${tut.rewardCoins})`
                    : t(tut.hintKey)}
                </span>

                <div className="flex items-center gap-1.5 shrink-0">
                  {tut.locateKind && onLocateTutorial && (
                    <button
                      onClick={() => onLocateTutorial(tut.locateKind!)}
                      className="flex items-center gap-1 px-2 py-1 rounded-sm bg-[#242E38] hover:bg-[#35414B] border border-[#35414B] hover:border-[#C49A57] text-[11px] font-medium text-[#E5E9EC] whitespace-nowrap cursor-pointer"
                    >
                      <Crosshair className="w-3 h-3 text-[#C49A57]" />
                      {t('tutLocate')}
                    </button>
                  )}

                  <button
                    onClick={onAdvanceTutorial}
                    className={`px-2.5 py-1 rounded-sm text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      tutorialStepCompleted || isFinalStep
                        ? 'bg-[#86B88A] hover:bg-[#78A987] text-[#101419]'
                        : 'bg-[#242E38] hover:bg-[#35414B] border border-[#35414B] text-[#E5E9EC]'
                    }`}
                  >
                    {isFinalStep
                      ? t('finish')
                      : tutorialStepCompleted
                      ? t('next')
                      : t('tutSkip')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Active Directive Tracker */}
        {(mission || challenge) && (
          <button
            onClick={onOpenQuests}
            className="pointer-events-auto text-left bg-[#1D252D] border border-[#35414B] hover:border-[#86B88A] rounded-sm px-3.5 py-2.5 w-full sm:w-auto max-w-sm transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#C49A57] mb-1">
              <span className="flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5" />
                {mission
                  ? `${t('directive')} ${mission.number}: ${getMissionTitle(mission, lang)}`
                  : challenge
                  ? getChallengeMeta(challenge.def, lang).title
                  : null}
              </span>
              {challenge && challenge.def.timeLimitSec > 0 && (
                <span className="font-mono-num text-[#E5E9EC]">
                  {Math.max(0, Math.ceil(challenge.def.timeLimitSec - challenge.elapsedSec))}s
                </span>
              )}
            </div>
            <div className="space-y-1">
              {(mission ? mission.objectives : challenge?.def.objectives || []).map((obj) => (
                <div
                  key={obj.id}
                  className="flex items-center justify-between gap-3 text-[11px] text-[#E5E9EC]"
                >
                  <span className="flex items-center gap-1.5 truncate">
                    {obj.completed ? (
                      <CheckCircle2 className="w-3 h-3 text-[#78A987] shrink-0" />
                    ) : (
                      <span className="w-1.5 h-1.5 bg-[#C49A57] shrink-0" />
                    )}
                    <span className={obj.completed ? 'line-through text-[#687580]' : ''}>
                      {getObjectiveDesc(obj.id, obj.description, lang)}
                    </span>
                  </span>
                  <span className="font-mono-num text-[#9BA6AF] shrink-0">
                    {Math.min(obj.currentQty, obj.targetQty)}/{obj.targetQty}
                  </span>
                </div>
              ))}
            </div>
          </button>
        )}

        {/* Live Operations Alert Strip */}
        {latestAlert && (
          <div
            onClick={() => {
              if (latestAlert.x !== undefined && latestAlert.y !== undefined) {
                onJumpTo(latestAlert.x, latestAlert.y);
              }
            }}
            className={`pointer-events-auto bg-[#1D252D] border rounded-sm px-3 py-2 max-w-xs text-xs flex items-center gap-2 ${
              latestAlert.type === 'success'
                ? 'border-[#78A987]'
                : latestAlert.type === 'error'
                ? 'border-[#C46F65]'
                : latestAlert.type === 'warning'
                ? 'border-[#C49A57]'
                : 'border-[#35414B]'
            } ${latestAlert.x !== undefined ? 'cursor-pointer' : ''}`}
          >
            {latestAlert.type === 'warning' || latestAlert.type === 'error' ? (
              <AlertTriangle className="w-3.5 h-3.5 text-[#C49A57] shrink-0" />
            ) : (
              <Info className="w-3.5 h-3.5 text-[#86B88A] shrink-0" />
            )}
            <span className="text-[#E5E9EC] truncate">{latestAlert.message}</span>
          </div>
        )}
      </div>
    </div>
  );
};
