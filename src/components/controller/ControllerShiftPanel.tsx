import { useEffect } from 'react';
import { motion } from 'framer-motion';
import { Button } from '../ui/Button';
import { ControllerIcons as Icons } from './controllerIcons';

export type ShiftWizardStep =
  | 'IDLE'          // 0: Основной экран хода
  | 'SELECT_LINE'   // Этап 1: Выбор типа линии (Ряды/Столбцы) и её номера (1–5) с подсветкой на ТВ
  | 'SELECT_DIR'    // Этап 2: Выбор направления (стрелка) и немедленное выполнение маневра
  | 'SELECT_AXIS'   // Совместимость: выбор оси
  | 'SELECT_INDEX'  // Совместимость: выбор индекса
  | 'CONFIRM';      // Совместимость: подтверждение

type ShiftAxis = 'ROW' | 'COL';
type ShiftDirection = 'LEFT' | 'RIGHT' | 'UP' | 'DOWN';

interface ControllerShiftPanelProps {
  shiftStep: ShiftWizardStep;
  selectedAxis: ShiftAxis;
  selectedIndex: number;
  selectedDir: ShiftDirection;
  boardSize: number;
  isUndoMove: boolean;
  setShiftStep: (step: ShiftWizardStep) => void;
  setSelectedAxis: (axis: ShiftAxis) => void;
  setSelectedIndex: (index: number) => void;
  updateLinePreview: (
    line: { type: ShiftAxis; index: number; direction?: 'FORWARD' | 'BACKWARD' },
    options?: { silent?: boolean }
  ) => void;
  handleResetShift: () => void;
  handleConfirmShift: () => void;
  handleExecuteShift: (direction: ShiftDirection) => void;
  isDirUndo: (direction: ShiftDirection) => boolean;
}

export function ControllerShiftPanel({
  shiftStep,
  selectedAxis,
  selectedIndex,
  selectedDir,
  boardSize,
  isUndoMove,
  setShiftStep,
  setSelectedAxis,
  setSelectedIndex,
  updateLinePreview,
  handleResetShift,
  handleConfirmShift,
  handleExecuteShift,
  isDirUndo,
}: ControllerShiftPanelProps) {
  useEffect(() => {
    if (shiftStep === 'IDLE') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleResetShift();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [shiftStep, handleResetShift]);

  if (shiftStep === 'IDLE') return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end bg-neo-scrim/85 select-none">
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Маневр поля"
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', damping: 28, stiffness: 280 }}
        className="neo-modal-dossier w-full max-h-[calc(100dvh-max(0.75rem,env(safe-area-inset-top)))] p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] rounded-t-neo-panel flex flex-col overflow-hidden"
      >
        <div className="neo-modal-spine" aria-hidden="true" />
        {/* Шапка панели маневра — фиксированная высота (Zero Layout Shift) */}
        <div className="relative z-10 min-h-12 flex flex-wrap items-center justify-between gap-1 border-b border-white/10 pb-2 shrink-0">
          <div className="flex items-center gap-2">
            <span className="font-display text-xs font-bold uppercase tracking-wider text-white">
              МАНЕВР ПОЛЯ
            </span>
          </div>
          <Button variant="secondary"
            onClick={handleResetShift}
            className="min-h-11 !h-auto px-3 py-2 text-xs touch-manipulation gap-1.5 uppercase"
          >
            <Icons.Close className="w-3 h-3 text-zinc-400" />
            <span>Отмена</span>
          </Button>
        </div>

        {/* Центральная зона с плавной анимацией шагов без скачков высоты */}
        <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar py-2">
          {/* ЭТАП 1: ВЫБОР ТИПА ЛИНИИ И ЕЁ НОМЕРА (1–5) С ПОДСВЕТКОЙ НА ТВ */}
          {(shiftStep === 'SELECT_LINE' || shiftStep === 'SELECT_AXIS' || shiftStep === 'SELECT_INDEX') && (
            <div className="w-full space-y-2">
              <div className="text-center space-y-0.5">
                <div className="font-display text-xs uppercase tracking-wider text-zinc-300 font-bold">
                  ЭТАП 1 • ВЫБЕРИТЕ ЛИНИЮ ДЛЯ МАНЕВРА
                </div>
                <div className="text-[11px] font-mono text-zinc-400">
                  Линия сразу подсвечивается на телевизоре
                </div>
              </div>

              {/* Переключатель оси: Горизонталь (Ряды) / Вертикаль (Столбцы) */}
              <div className="grid grid-cols-2 gap-2 w-full max-w-xs mx-auto">
                <Button variant={selectedAxis === 'ROW' ? 'law' : 'secondary'} aria-pressed={selectedAxis === 'ROW'}
                  onClick={() => {
                    setSelectedAxis('ROW');
                    updateLinePreview({ type: 'ROW', index: selectedIndex });
                  }}
                  className="relative overflow-hidden min-h-11 !h-auto pl-4 pr-3 py-2 text-xs touch-manipulation gap-1.5 font-display uppercase tracking-wider"
                >
                  <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-blue-600" />
                  <Icons.AxisHorizontal className="w-3.5 h-3.5" />
                  <span>Горизонталь</span>
                </Button>
                <Button variant={selectedAxis === 'COL' ? 'law' : 'secondary'} aria-pressed={selectedAxis === 'COL'}
                  onClick={() => {
                    setSelectedAxis('COL');
                    updateLinePreview({ type: 'COL', index: selectedIndex });
                  }}
                  className="relative overflow-hidden min-h-11 !h-auto pl-4 pr-3 py-2 text-xs touch-manipulation gap-1.5 font-display uppercase tracking-wider"
                >
                  <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-blue-600" />
                  <Icons.AxisVertical className="w-3.5 h-3.5" />
                  <span>Вертикаль</span>
                </Button>
              </div>

              {/* Выбор номера линии 1–5 */}
              <div className="flex flex-col gap-1.5 w-full max-w-xs mx-auto">
                {Array.from({ length: boardSize }, (_, i) => i).map((i) => (
                  <Button variant="secondary"
                    key={i}
                    onClick={() => {
                      setSelectedIndex(i);
                      updateLinePreview({ type: selectedAxis, index: i });
                      setShiftStep('SELECT_DIR');
                    }}
                    className="relative overflow-hidden min-h-11 !h-auto pl-4 pr-3 py-2 text-xs touch-manipulation w-full !justify-between group"
                  >
                    <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-blue-600" />
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded bg-zinc-950 border border-white/15 flex items-center justify-center font-mono text-[11px] font-bold text-zinc-200 group-hover:border-blue-400 group-hover:text-blue-300">
                        {i + 1}
                      </span>
                      <span className="font-display text-xs font-bold uppercase tracking-wider text-white">
                        {selectedAxis === 'ROW' ? `РЯД #${i + 1}` : `СТОЛБЕЦ #${i + 1}`}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-zinc-400 group-hover:text-blue-300">
                      <span className="text-[11px] font-mono font-bold">Выбрать →</span>
                    </div>
                  </Button>
                ))}
              </div>
            </div>
          )}

          {/* ЭТАП 2: ВЫБОР НАПРАВЛЕНИЯ С МГНОВЕННЫМ ВЫПОЛНЕНИЕМ ХОДА */}
          {shiftStep === 'SELECT_DIR' && (
            <div className="w-full space-y-3">
              <div className="text-center space-y-0.5">
                <div className="font-display text-xs uppercase tracking-wider text-zinc-300 font-bold">
                  {`ЭТАП 2 • НАПРАВЛЕНИЕ ДЛЯ ${selectedAxis === 'ROW' ? `РЯДА #${selectedIndex + 1}` : `СТОЛБЦА #${selectedIndex + 1}`}`}
                </div>
                <div className="font-display text-xs text-blue-300 font-bold uppercase tracking-wider">
                  Нажатие стрелки сразу завершает ход
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 w-full pt-1 max-w-xs mx-auto">
                {selectedAxis === 'ROW' ? (
                  <>
                    <Button variant="law"
                      onClick={() => handleExecuteShift('LEFT')}
                      onMouseEnter={() => !isDirUndo('LEFT') && updateLinePreview({ type: 'ROW', index: selectedIndex, direction: 'BACKWARD' }, { silent: true })}
                      onFocus={() => !isDirUndo('LEFT') && updateLinePreview({ type: 'ROW', index: selectedIndex, direction: 'BACKWARD' }, { silent: true })}
                      onMouseLeave={() => updateLinePreview({ type: 'ROW', index: selectedIndex }, { silent: true })}
                      disabled={isDirUndo('LEFT')}
                      title={isDirUndo('LEFT') ? 'Anti-Undo: отмена предыдущего хода соперника запрещена' : undefined}
                      className="relative overflow-hidden min-h-20 !h-auto pl-4 pr-3 py-2 text-xs touch-manipulation flex-col gap-1.5"
                    >
                      <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1.5 ${isDirUndo('LEFT') ? 'bg-zinc-600/50' : 'bg-blue-600'}`} />
                      <Icons.ArrowLeft />
                      <div className="font-display text-xs font-bold uppercase tracking-wider">ВЛЕВО</div>
                      {isDirUndo('LEFT') && (
                        <span className="text-[11px] font-mono text-rose-300/90">
                          Запрещено · Anti-Undo
                        </span>
                      )}
                    </Button>
                    <Button variant="law"
                      onClick={() => handleExecuteShift('RIGHT')}
                      onMouseEnter={() => !isDirUndo('RIGHT') && updateLinePreview({ type: 'ROW', index: selectedIndex, direction: 'FORWARD' }, { silent: true })}
                      onFocus={() => !isDirUndo('RIGHT') && updateLinePreview({ type: 'ROW', index: selectedIndex, direction: 'FORWARD' }, { silent: true })}
                      onMouseLeave={() => updateLinePreview({ type: 'ROW', index: selectedIndex }, { silent: true })}
                      disabled={isDirUndo('RIGHT')}
                      title={isDirUndo('RIGHT') ? 'Anti-Undo: отмена предыдущего хода соперника запрещена' : undefined}
                      className="relative overflow-hidden min-h-20 !h-auto pl-4 pr-3 py-2 text-xs touch-manipulation flex-col gap-1.5"
                    >
                      <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1.5 ${isDirUndo('RIGHT') ? 'bg-zinc-600/50' : 'bg-blue-600'}`} />
                      <Icons.ArrowRight />
                      <div className="font-display text-xs font-bold uppercase tracking-wider">ВПРАВО</div>
                      {isDirUndo('RIGHT') && (
                        <span className="text-[11px] font-mono text-rose-300/90">
                          Запрещено · Anti-Undo
                        </span>
                      )}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button variant="law"
                      onClick={() => handleExecuteShift('UP')}
                      onMouseEnter={() => !isDirUndo('UP') && updateLinePreview({ type: 'COL', index: selectedIndex, direction: 'BACKWARD' }, { silent: true })}
                      onFocus={() => !isDirUndo('UP') && updateLinePreview({ type: 'COL', index: selectedIndex, direction: 'BACKWARD' }, { silent: true })}
                      onMouseLeave={() => updateLinePreview({ type: 'COL', index: selectedIndex }, { silent: true })}
                      disabled={isDirUndo('UP')}
                      title={isDirUndo('UP') ? 'Anti-Undo: отмена предыдущего хода соперника запрещена' : undefined}
                      className="relative overflow-hidden min-h-20 !h-auto pl-4 pr-3 py-2 text-xs touch-manipulation flex-col gap-1.5"
                    >
                      <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1.5 ${isDirUndo('UP') ? 'bg-zinc-600/50' : 'bg-blue-600'}`} />
                      <Icons.ArrowUp />
                      <div className="font-display text-xs font-bold uppercase tracking-wider">ВВЕРХ</div>
                      {isDirUndo('UP') && (
                        <span className="text-[11px] font-mono text-rose-300/90">
                          Запрещено · Anti-Undo
                        </span>
                      )}
                    </Button>
                    <Button variant="law"
                      onClick={() => handleExecuteShift('DOWN')}
                      onMouseEnter={() => !isDirUndo('DOWN') && updateLinePreview({ type: 'COL', index: selectedIndex, direction: 'FORWARD' }, { silent: true })}
                      onFocus={() => !isDirUndo('DOWN') && updateLinePreview({ type: 'COL', index: selectedIndex, direction: 'FORWARD' }, { silent: true })}
                      onMouseLeave={() => updateLinePreview({ type: 'COL', index: selectedIndex }, { silent: true })}
                      disabled={isDirUndo('DOWN')}
                      title={isDirUndo('DOWN') ? 'Anti-Undo: отмена предыдущего хода соперника запрещена' : undefined}
                      className="relative overflow-hidden min-h-20 !h-auto pl-4 pr-3 py-2 text-xs touch-manipulation flex-col gap-1.5"
                    >
                      <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1.5 ${isDirUndo('DOWN') ? 'bg-zinc-600/50' : 'bg-blue-600'}`} />
                      <Icons.ArrowDown />
                      <div className="font-display text-xs font-bold uppercase tracking-wider">ВНИЗ</div>
                      {isDirUndo('DOWN') && (
                        <span className="text-[11px] font-mono text-rose-300/90">
                          Запрещено · Anti-Undo
                        </span>
                      )}
                    </Button>
                  </>
                )}
              </div>

              {(isDirUndo('LEFT') || isDirUndo('RIGHT') || isDirUndo('UP') || isDirUndo('DOWN')) && (
                <div className="neo-clearance-tag neo-clearance-tag--threat max-w-xs mx-auto">
                  <div className="neo-clearance-spine" aria-hidden="true" />
                  <div className="relative z-10 flex-1 p-2 text-[11px] font-bold text-rose-200 font-mono text-center">
                    Anti-Undo: ход отменяет предыдущий маневр соперника
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ШАГ 4: ЭКРАН ПОДТВЕРЖДЕНИЯ ДЕЙСТВИЯ (СОВМЕСТИМОСТЬ) */}
          {shiftStep === 'CONFIRM' && (
            <div className="neo-dossier-folder neo-dossier-folder--law w-full">
              <div className="neo-dossier-folder-spine" aria-hidden="true" />
              <div className="relative z-10 flex-1 p-4 text-center space-y-3">
                <div className="font-display text-[11px] uppercase tracking-wider text-zinc-400 font-bold">
                  ПОДТВЕРДИТЕ ДЕЙСТВИЕ
                </div>

                <div className="font-display text-sm font-black text-white uppercase tracking-wider">
                  {`Выполнить маневр: ${selectedAxis === 'ROW' ? `ряд #${selectedIndex + 1}` : `столбец #${selectedIndex + 1}`} ${
                    selectedDir === 'LEFT' ? 'влево' : selectedDir === 'RIGHT' ? 'вправо' : selectedDir === 'UP' ? 'вверх' : 'вниз'
                  }?`}
                </div>

                <div className="neo-dossier-perforation pt-3 flex justify-center">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-zinc-950 border border-white/15 font-mono text-xs text-zinc-200">
                    <span>{selectedAxis === 'ROW' ? `РЯД ${selectedIndex + 1}` : `СТОЛБЕЦ ${selectedIndex + 1}`}</span>
                    <span className="text-blue-400 font-bold font-display uppercase tracking-wider">
                      {selectedDir === 'LEFT' && '← ВЛЕВО'}
                      {selectedDir === 'RIGHT' && 'ВПРАВО →'}
                      {selectedDir === 'UP' && '↑ ВВЕРХ'}
                      {selectedDir === 'DOWN' && 'ВНИЗ ↓'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Фиксированная нижняя панель навигации */}
        <div className="relative z-10 neo-dossier-perforation h-14 flex items-center gap-2 pt-2 shrink-0">
          {(shiftStep === 'SELECT_LINE' || shiftStep === 'SELECT_AXIS' || shiftStep === 'SELECT_INDEX') && (
            <Button variant="secondary"
              onClick={handleResetShift}
              className="min-h-11 !h-auto px-3 py-2 text-xs touch-manipulation w-full uppercase"
            >
              Назад к пульту
            </Button>
          )}

          {shiftStep === 'SELECT_DIR' && (
            <Button variant="secondary"
              onClick={() => {
                setShiftStep('SELECT_LINE');
                updateLinePreview({ type: selectedAxis, index: selectedIndex });
              }}
              className="min-h-11 !h-auto px-3 py-2 text-xs touch-manipulation w-full uppercase"
            >
              ← К выбору линии
            </Button>
          )}

          {shiftStep === 'CONFIRM' && (
            <div className="grid grid-cols-2 gap-2.5 w-full">
              <Button variant="secondary"
                onClick={() => setShiftStep('SELECT_DIR')}
                className="min-h-11 !h-auto px-3 py-2 text-xs touch-manipulation gap-1.5 uppercase"
              >
                Отмена
              </Button>
              <Button variant="law"
                onClick={handleConfirmShift}
                disabled={isUndoMove}
                title={isUndoMove ? 'Anti-Undo: отмена предыдущего хода соперника запрещена' : undefined}
                className="min-h-11 !h-auto px-3 py-2 text-xs touch-manipulation flex-col"
              >
                <span>Подтвердить</span>
                {isUndoMove && (
                  <span className="text-[11px] font-mono font-medium normal-case tracking-normal text-rose-300/90 leading-tight">
                    Anti-Undo
                  </span>
                )}
              </Button>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
