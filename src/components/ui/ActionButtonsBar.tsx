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

const actionButtonClass = "w-full min-h-[44px] !h-auto py-2.5 px-3 text-xs sm:text-sm !font-black uppercase tracking-wider touch-manipulation";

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
          const isRed = act.id.includes('KILL') || act.id.includes('ATTACK') || act.id === 'kill_basic' || act.id === 'capture_spy';
          const isAmber = act.id.includes('ROB') || act.id === 'rob_basic';
          const isBlue = act.id.includes('ACCUSE') || act.id.includes('PATROL') || act.id.includes('INTERROGATE') || act.id.includes('SWEAR_IN') || act.id === 'accuse_basic' || act.id === 'patrol_call' || act.id === 'interrogate_spy' || act.id === 'QUESTION' || act.id === 'DUEL_ASK_QUESTION';
          const variant = isRed ? "danger" : isBlue ? "law" : isAmber ? "reward" : "secondary";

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
          <span className="whitespace-normal break-words">Зачистка</span>
        </Button>
      )}
    </div>
  );
};
