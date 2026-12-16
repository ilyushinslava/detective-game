import React from 'react';
import { ActionIcons } from './ActionIcons';
import { Button } from './Button';

export interface ActionButtonItem {
  id: string;
  label: string;
  disabled?: boolean;
  isRed?: boolean;
  compactPair?: boolean;
  onClick: () => void;
}

interface ActionButtonsBarProps {
  actions: ActionButtonItem[];
  controllerLayout?: boolean;
  cleanupAction?: {
    disabled?: boolean;
    onClick: () => void;
  } | null;
  className?: string;
}

const actionButtonClass = "relative overflow-hidden w-full min-h-[44px] !h-auto py-2.5 pl-4 pr-3 text-xs sm:text-sm !font-black uppercase tracking-wider touch-manipulation";

export const ActionButtonsBar: React.FC<ActionButtonsBarProps> = ({
  actions,
  controllerLayout = false,
  cleanupAction,
  className = '',
}) => {
  const renderIcon = (id: string) => {
    const upperId = id.toUpperCase();

    if (upperId === 'SHIFT') return <ActionIcons.Shift />;
    if (upperId.includes('KILL') || upperId.includes('ATTACK')) return <ActionIcons.Kill />;
    if (upperId.includes('CLEANUP')) return <ActionIcons.Cleanup />;
    if (upperId.includes('EXONERATE') || upperId.includes('ALIBI')) return <ActionIcons.Exonerate />;
    if (upperId.includes('ACCUSE') || upperId.includes('CAPTURE') || upperId.includes('ARREST')) return <ActionIcons.Arrest />;
    if (upperId.includes('INTERROGATE') || upperId.includes('QUESTION') || upperId.includes('RADAR')) return <ActionIcons.Interrogate />;
    if (upperId.includes('DISGUISE') || upperId.includes('ESCAPE')) return <ActionIcons.Disguise />;
    if (upperId.includes('ROB')) return <ActionIcons.Rob />;
    if (upperId.includes('PATROL') || upperId.includes('OFFICER') || upperId.includes('SWEAR_IN')) return <ActionIcons.Patrol />;

    return <ActionIcons.Shift />;
  };

  return (
    <div className={`w-full flex flex-col gap-2 ${className}`}>
      <div className={controllerLayout ? "controller-action-grid w-full grid grid-cols-2 gap-2" : "w-full grid grid-cols-1 sm:grid-cols-2 gap-2"}>
        {actions.map((act) => {
          const upperId = act.id.toUpperCase();
          const isThreat =
            act.isRed ||
            upperId.includes('KILL') ||
            upperId.includes('ATTACK') ||
            upperId.includes('ACCUSE') ||
            upperId.includes('ARREST') ||
            upperId.includes('CAPTURE') ||
            upperId.includes('CLEANUP');
          const isAmber = upperId.includes('ROB');
          const isLaw =
            !isThreat &&
            !isAmber &&
            (upperId === 'SHIFT' ||
              upperId.includes('EXONERATE') ||
              upperId.includes('ALIBI') ||
              upperId.includes('PATROL') ||
              upperId.includes('INTERROGATE') ||
              upperId.includes('SWEAR_IN') ||
              upperId === 'QUESTION' ||
              upperId === 'DUEL_ASK_QUESTION');
          const variant = isThreat ? "danger" : isLaw ? "law" : isAmber ? "reward" : "secondary";
          const spineClass = isThreat
            ? "bg-rose-600"
            : isAmber
              ? "bg-accent-warning"
              : "bg-blue-600";

          return (
            <Button
              key={act.id}
              variant={variant}
              icon={renderIcon(act.id)}
              data-action-id={act.id}
              data-compact-pair={controllerLayout && act.compactPair ? true : undefined}
              onClick={act.onClick}
              disabled={act.disabled}
              className={actionButtonClass}
            >
              <span
                aria-hidden="true"
                className={`absolute inset-y-0 left-0 w-1.5 ${spineClass}`}
              />
              <span className="whitespace-normal break-words">{act.label}</span>
            </Button>
          );
        })}
      </div>

      {cleanupAction && (
        <Button
          variant="danger"
          icon={renderIcon("CLEANUP")}
          onClick={cleanupAction.onClick}
          disabled={cleanupAction.disabled}
          className={actionButtonClass}
        >
          <span
            aria-hidden="true"
            className="absolute inset-y-0 left-0 w-1.5 bg-rose-600"
          />
          <span className="whitespace-normal break-words">Зачистка</span>
        </Button>
      )}
    </div>
  );
};
