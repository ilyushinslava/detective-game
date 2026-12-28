import { useTranslation } from "../../i18n/context";
import React from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import type { Character, GameModeType } from '../../types/game';
import type { ActionDescriptor } from '../../hooks/useGameActions';
import { hapticImpactLight, hapticConfirm } from '../../utils/haptics';
import { ActionButtonsBar, type ActionButtonItem } from '../ui/ActionButtonsBar';
import { ThinkingBanner } from '../ui/ThinkingBanner';
import { Button } from '../ui/Button';
import { Icons as UiIcons } from '../ui/Icons';
import { Modal } from '../ui/Modal';
import { CharacterCard } from '../CharacterCard';
import { ControllerIcons as Icons } from './controllerIcons';

interface ControllerActionsPanelProps {
  isDuel: boolean;
  isKiller: boolean;
  handIdsCount: number;
  isMaskHand: boolean;
  onOpenHandSheet: () => void;
  activeAIThinking: boolean;
  actionsScrollRef: React.RefObject<HTMLDivElement>;
  rejectMessage: string | null;
  controllerActions: ActionButtonItem[];
  activePhase?: 'SHIFT' | 'ACTION';
  isSubmittingAction?: boolean;
}

export const ControllerActionsPanel: React.FC<ControllerActionsPanelProps> = ({
  isDuel,
  isKiller,
  handIdsCount,
  isMaskHand,
  onOpenHandSheet,
  activeAIThinking,
  actionsScrollRef,
  rejectMessage,
  controllerActions,
  activePhase = 'ACTION',
  isSubmittingAction = false,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const shouldReduceMotion = useReducedMotion();

  return (
  <div data-duel={isDuel || undefined} className="controller-actions relative z-10 flex min-h-[6rem] flex-col">
    <div className="mb-1 h-compact:mb-0 flex min-h-10 shrink-0 items-center justify-between gap-2">
      <div
        className={`flex min-w-0 ${
          handIdsCount > 0 ? 'flex-col items-start gap-0.5' : 'flex-wrap items-center gap-1.5'
        }`}
      >
        <span className="font-display text-xs font-bold uppercase tracking-wider text-zinc-300 leading-tight">{g.availableActions}</span>
        <motion.span
          key={isSubmittingAction ? 'submitting' : activePhase}
          data-testid="controller-phase-badge"
          initial={shouldReduceMotion ? false : { opacity: 0.65, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-mono font-bold uppercase tracking-wider leading-none ${
            isSubmittingAction
              ? 'bg-blue-950/90 border-blue-400/70 text-blue-100'
              : activePhase === 'SHIFT'
                ? 'bg-blue-950/80 border-blue-500/60 text-blue-200'
                : isKiller
                  ? 'bg-rose-950/80 border-rose-500/50 text-rose-200'
                  : 'bg-blue-950/80 border-blue-500/50 text-blue-200'
          }`}
        >
          <span
            aria-hidden="true"
            className={`size-1.5 rounded-full shrink-0 ${
              isSubmittingAction
                ? 'bg-blue-400 animate-pulse'
                : activePhase === 'SHIFT'
                  ? 'bg-blue-400'
                  : isKiller
                    ? 'bg-rose-400'
                    : 'bg-blue-400'
            }`}
          />
          <span>
            {isSubmittingAction
              ? g.sending
              : activePhase === 'SHIFT'
                ? g.shiftAction
                : g.shiftActionLabel}
          </span>
        </motion.span>
      </div>
      {handIdsCount > 0 && (
        <Button
          variant="secondary"
          className="!h-11 min-h-[44px] shrink-0 rounded-neo-control px-3 text-xs touch-manipulation"
          onClick={() => {
            hapticImpactLight();
            onOpenHandSheet();
          }}
        >
          {isMaskHand ? g.masks : g.file} ({handIdsCount})
        </Button>
      )}
    </div>
    {activeAIThinking && (
      <ThinkingBanner label={g.opponentTurnCaps} className="mb-2" />
    )}
    <div ref={actionsScrollRef} data-testid="controller-actions-scroll" className="min-h-0 space-y-1.5 overflow-y-auto overscroll-contain custom-scrollbar touch-pan-y">
      <AnimatePresence>
        {rejectMessage && (
          <motion.div
            key="controller-reject-banner"
            data-testid="controller-reject-banner"
            role="status"
            aria-live="polite"
            initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.2, ease: 'easeOut' }}
            className="min-w-0"
          >
            <div className="neo-clearance-tag neo-clearance-tag--threat w-full">
              <div className="neo-clearance-spine" aria-hidden="true" />
              <div className="relative z-10 flex items-start gap-2.5 text-rose-100 px-3 py-2 flex-1 min-w-0">
                <span className="shrink-0 text-rose-300 mt-0.5" aria-hidden="true">
                  <UiIcons.AlertCircle className="w-4 h-4" />
                </span>
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="font-display text-xs uppercase tracking-wider text-rose-300">
                    {g.actionRejected}
                  </span>
                  <span
                    data-testid="controller-reject-reason"
                    className="font-sans text-sm leading-snug whitespace-normal break-words"
                  >
                    {rejectMessage}
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <ActionButtonsBar
        controllerLayout
        actions={controllerActions}
      />
    </div>
  </div>
  );
};

interface ControllerActionConfirmModalProps {
  pendingAction: ActionDescriptor | null;
  pendingTargetCharacter: Character | null;
  mode: GameModeType | undefined;
  isUniformedOfficer?: boolean;
  isTargetVictim?: boolean;
  isRadarCenter?: boolean;
  errorTargetId: string | null;
  marks: Record<string, string>;
  isAwaitingTurnEnd: boolean;
  isSubmittingAction: boolean;
  isConfirmDisabled: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ControllerActionConfirmModal: React.FC<ControllerActionConfirmModalProps> = ({
  pendingAction,
  pendingTargetCharacter,
  mode,
  isUniformedOfficer = false,
  isTargetVictim = false,
  isRadarCenter = false,
  errorTargetId,
  marks,
  isAwaitingTurnEnd,
  isSubmittingAction,
  isConfirmDisabled,
  onCancel,
  onConfirm,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  return (
    <Modal
      isOpen={Boolean(pendingAction)}
      onClose={onCancel}
      variant="sheet"
      scrollable={true}
      maxWidth="max-w-sm"
      overlayClassName="font-sans"
      className={`${pendingAction?.isRed ? 'neo-modal-dossier--danger' : ''} items-center text-center`}
      footer={
        pendingAction ? (
          <div className="grid grid-cols-2 gap-3 w-full">
            <button
              type="button"
              onClick={() => {
                hapticImpactLight();
                onCancel();
              }}
              className="min-h-[44px] py-3.5 neo-btn neo-button-secondary text-xs font-display font-bold uppercase tracking-wider text-zinc-200 touch-manipulation select-none enabled:active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80"
            >
              {g.cancel}
            </button>
            <button
              type="button"
              disabled={isAwaitingTurnEnd || isSubmittingAction || isConfirmDisabled}
              onClick={() => {
                hapticConfirm();
                onConfirm();
              }}
              className={`relative overflow-hidden min-h-[44px] py-3.5 pl-4 pr-3 neo-btn text-xs font-display font-bold uppercase tracking-wider text-white touch-manipulation select-none enabled:active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 flex items-center justify-center gap-2 ${
                pendingAction.isRed ? 'neo-button-danger' : 'neo-button-law'
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute inset-y-0 left-0 w-1.5 ${pendingAction.isRed ? 'bg-rose-600' : 'bg-blue-600'}`}
              />
              {isAwaitingTurnEnd || isSubmittingAction ? (
                <>
                  <span className="w-3.5 h-3.5 rounded-full border-2 border-white/30 border-t-white animate-spin" aria-hidden="true" />
                  {g.sendingLabel}
                </>
              ) : (
                g.confirm
              )}
            </button>
          </div>
        ) : undefined
      }
    >
      {pendingAction && (
        <div className="flex flex-col items-center text-center w-full">
          <div className={`relative z-10 w-14 h-14 rounded-xl border flex items-center justify-center mb-3 shadow-lg shrink-0 ${
            pendingAction.isRed
              ? 'border-rose-500/40 bg-rose-950/50 text-rose-300 shadow-[0_0_15px_rgba(225,29,72,0.3)]'
              : 'border-blue-500/40 bg-blue-950/50 text-blue-300 shadow-[0_0_15px_rgba(37,99,235,0.3)]'
          }`}>
            <Icons.Target />
          </div>

          <div className="relative z-10 font-display text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
            {g.confirmActionTitle}
          </div>

          <h3 className={`relative z-10 font-display text-lg font-black uppercase tracking-wider mb-3 ${pendingAction.isRed ? 'text-rose-400' : 'text-blue-400'}`}>
            {pendingAction.label}
          </h3>

          {pendingAction.requiresTarget && pendingTargetCharacter && (
            <div
              className={`relative z-10 neo-dossier-folder ${
                pendingAction.isRed ? 'neo-dossier-folder--threat' : 'neo-dossier-folder--law'
              } w-full text-left mb-4`}
            >
              <div className="neo-dossier-folder-spine" aria-hidden="true" />
              <div className="relative z-10 flex items-center gap-3 p-3 flex-1 min-w-0">
                <div className="relative w-12 h-12 rounded-lg border border-white/20 bg-zinc-950 shrink-0 overflow-visible">
                  <span aria-hidden="true" className="neo-vf-corner neo-vf-tl" />
                  <span aria-hidden="true" className="neo-vf-corner neo-vf-tr" />
                  <span aria-hidden="true" className="neo-vf-corner neo-vf-bl" />
                  <span aria-hidden="true" className="neo-vf-corner neo-vf-br" />
                  <div className="w-full h-full rounded-md overflow-hidden relative">
                    <CharacterCard
                      mode={mode || 'MANIAC_VS_OPERATIVE'}
                      character={pendingTargetCharacter}
                      isSelected={false}
                      isUniformedOfficer={isUniformedOfficer}
                      isTargetVictim={isTargetVictim}
                      isRadarCenter={isRadarCenter}
                      isError={pendingTargetCharacter.id === errorTargetId}
                      isPVP={true}
                      onClick={() => {}}
                    />
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-zinc-400">
                      {g.target}{pendingTargetCharacter.id.replace('c', '').padStart(2, '0')}
                    </span>
                    {marks[pendingTargetCharacter.id] === 'CLEARED' && (
                      <span className="neo-personal-alibi">
                        {g.alibi}
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-bold text-zinc-100 whitespace-normal break-words leading-tight mt-0.5">
                    {pendingTargetCharacter.name}
                  </div>
                </div>
              </div>
            </div>
          )}

          <p className="relative z-10 text-xs text-zinc-400 mb-2 leading-relaxed">
            {pendingAction.requiresTarget && pendingTargetCharacter
              ? g.confirmTarget(pendingTargetCharacter.name)
              : g.confirmAction(pendingAction.label)}
          </p>
        </div>
      )}
    </Modal>
  );
};
