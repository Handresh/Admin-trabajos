import React, { useEffect, useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { APU_COMMON_UNITS } from '@/domain/apuCalculator';
import {
  calculateTaskProgressPercent,
  getTaskExecutedQuantity,
  getTaskPlannedQuantity,
  getTaskUnit,
  isTaskCompleted,
  roundTaskQuantity,
} from '@/domain/quoteCalculator';
import type {
  Project,
  ProjectTask,
  ProjectTaskInput,
  UpdateProjectTaskProgressInput,
} from '@/domain/types';

interface ProjectTasksProgressSectionProps {
  project: Project;
  canUpdateWork: boolean;
  canEditMeta: boolean;
  onAddTask: (input: ProjectTaskInput) => Promise<void>;
  onUpdateTaskProgress: (
    taskId: string,
    input: UpdateProjectTaskProgressInput,
  ) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

function parseDecimalInput(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  return num;
}

function formatQty(value: number): string {
  return value.toLocaleString('es-CL', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  });
}

function formatQtyInput(value: number): string {
  return String(roundTaskQuantity(value));
}

function formatPercent(value: number): string {
  return value.toLocaleString('es-CL', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  });
}

interface TaskCardRowProps {
  task: ProjectTask;
  canUpdateWork: boolean;
  canEditMeta: boolean;
  onUpdateTaskProgress: (
    taskId: string,
    input: UpdateProjectTaskProgressInput,
  ) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const TaskCardRow: React.FC<TaskCardRowProps> = ({
  task,
  canUpdateWork,
  canEditMeta,
  onUpdateTaskProgress,
  onDeleteTask,
  onNotify,
}) => {
  const planned = getTaskPlannedQuantity(task);
  const executed = getTaskExecutedQuantity(task);
  const unit = getTaskUnit(task);
  const completed = isTaskCompleted(task);
  const percent = calculateTaskProgressPercent(task);

  const [execDraft, setExecDraft] = useState(formatQtyInput(executed));
  const [saving, setSaving] = useState(false);

  const [editingMeta, setEditingMeta] = useState(false);
  const [editTitle, setEditTitle] = useState(task.title);
  const [editPlanned, setEditPlanned] = useState(formatQtyInput(planned));
  const [editUnit, setEditUnit] = useState(unit);

  useEffect(() => {
    setExecDraft(formatQtyInput(executed));
  }, [executed]);

  useEffect(() => {
    if (!editingMeta) {
      setEditTitle(task.title);
      setEditPlanned(formatQtyInput(planned));
      setEditUnit(unit);
    }
  }, [editingMeta, planned, task.title, unit]);

  const parsedDraft = parseDecimalInput(execDraft);
  const hasDraftChange =
    parsedDraft !== null && Math.abs(roundTaskQuantity(parsedDraft) - executed) > 1e-6;

  const handleSaveExecuted = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const parsed = parseDecimalInput(execDraft);
    if (parsed === null || parsed < 0) {
      onNotify?.('Ingresa una cantidad ejecutada válida (0 o mayor).', 'error');
      return;
    }
    const clamped = roundTaskQuantity(Math.min(planned, parsed));
    setSaving(true);
    try {
      await onUpdateTaskProgress(task.id, { executedQuantity: clamped });
      setExecDraft(formatQtyInput(clamped));
    } finally {
      setSaving(false);
    }
  };

  const handleCompleteAll = async () => {
    setSaving(true);
    try {
      await onUpdateTaskProgress(task.id, { executedQuantity: planned });
      setExecDraft(formatQtyInput(planned));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = editTitle.trim();
    if (!cleanTitle) {
      onNotify?.('La descripción de la partida no puede estar vacía.', 'error');
      return;
    }
    const parsedPlanned = parseDecimalInput(editPlanned);
    if (parsedPlanned === null || parsedPlanned <= 0) {
      onNotify?.('La cubicación total debe ser un número mayor a 0.', 'error');
      return;
    }
    const nextPlanned = roundTaskQuantity(parsedPlanned);
    const nextExecuted = roundTaskQuantity(Math.min(nextPlanned, executed));

    setSaving(true);
    try {
      await onUpdateTaskProgress(task.id, {
        title: cleanTitle,
        plannedQuantity: nextPlanned,
        unit: editUnit.trim() || 'Unid',
        executedQuantity: nextExecuted,
      });
      setEditingMeta(false);
    } finally {
      setSaving(false);
    }
  };

  const badgeClass = completed
    ? 'bg-[#34C759]/15 text-[#1E7E34]'
    : percent > 0
      ? 'bg-[#007AFF]/12 text-[#0062CC]'
      : 'bg-black/[0.06] text-[#6E6E73]';

  return (
    <div className="rounded-xl border border-black/[0.07] bg-[#FAFAFC] p-3">
      {editingMeta ? (
        <form onSubmit={(e) => void handleSaveMeta(e)} className="space-y-2.5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#6E6E73]">
                Partida
              </label>
              <input
                type="text"
                className="mac-input !py-1.5 text-xs"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
              />
            </div>
            <div className="sm:col-span-3">
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#6E6E73]">
                Cubicación total
              </label>
              <input
                type="text"
                inputMode="decimal"
                className="mac-input !py-1.5 text-xs"
                value={editPlanned}
                onChange={(e) => setEditPlanned(e.target.value)}
              />
            </div>
            <div className="sm:col-span-3">
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[#6E6E73]">
                Unidad
              </label>
              <input
                type="text"
                list="project-task-units"
                className="mac-input !py-1.5 text-xs"
                value={editUnit}
                onChange={(e) => setEditUnit(e.target.value)}
              />
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingMeta(false)}
              className="mac-btn-secondary !px-2.5 !py-1 text-xs"
            >
              <X className="h-3.5 w-3.5" />
              <span>Cancelar</span>
            </button>
            <button
              type="submit"
              disabled={saving}
              className="mac-btn-primary !px-2.5 !py-1 text-xs"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Guardar cambios</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold leading-snug text-[#1D1D1F]">
                {task.title}
              </p>
              <p className="mt-0.5 text-[11px] text-[#6E6E73]">
                Ejecutado:{' '}
                <span className="font-semibold text-[#1D1D1F]">
                  {formatQty(executed)}
                </span>{' '}
                / {formatQty(planned)} {unit}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${badgeClass}`}
              >
                {formatPercent(percent)}%
              </span>
              {canEditMeta && (
                <button
                  type="button"
                  onClick={() => setEditingMeta(true)}
                  className="rounded-lg p-1 text-[#6E6E73] transition hover:bg-black/[0.06] hover:text-[#1D1D1F]"
                  title="Editar partida y cubicación"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
              {canEditMeta && (
                <button
                  type="button"
                  onClick={() => void onDeleteTask(task.id)}
                  className="rounded-lg p-1 text-[#8E8E93] transition hover:bg-[#FF3B30]/10 hover:text-[#FF3B30]"
                  title="Eliminar partida"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/[0.07]">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                completed ? 'bg-[#34C759]' : 'bg-[#007AFF]'
              }`}
              style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
            />
          </div>

          {canUpdateWork && (
            <form
              onSubmit={(e) => void handleSaveExecuted(e)}
              className="flex flex-wrap items-center justify-between gap-2 pt-0.5"
            >
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <label className="text-[11px] font-medium text-[#6E6E73]">
                  Avance:
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label={`Avance ejecutado de ${task.title}`}
                  className="mac-input !w-24 !px-2 !py-1 text-right text-xs font-semibold"
                  value={execDraft}
                  onChange={(e) => setExecDraft(e.target.value)}
                />
                <span className="text-[11px] text-[#6E6E73]">
                  / {formatQty(planned)} {unit}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="submit"
                  disabled={saving || !hasDraftChange}
                  className={
                    hasDraftChange
                      ? 'mac-btn-primary !px-2.5 !py-1 text-[11px]'
                      : 'mac-btn-secondary !px-2.5 !py-1 text-[11px] opacity-60'
                  }
                >
                  Guardar
                </button>
                {!completed && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleCompleteAll()}
                    className="mac-btn-secondary !px-2.5 !py-1 text-[11px] text-[#1E7E34]"
                  >
                    Completar 100%
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
};

export const ProjectTasksProgressSection: React.FC<ProjectTasksProgressSectionProps> = ({
  project,
  canUpdateWork,
  canEditMeta,
  onAddTask,
  onUpdateTaskProgress,
  onDeleteTask,
  onNotify,
}) => {
  const [newTitle, setNewTitle] = useState('');
  const [newPlanned, setNewPlanned] = useState('1');
  const [newUnit, setNewUnit] = useState('Unid');
  const [adding, setAdding] = useState(false);

  const completedCount = project.tasks.filter((task) => isTaskCompleted(task)).length;

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = newTitle.trim();
    if (!cleanTitle) {
      onNotify?.('Ingresa la descripción de la partida.', 'error');
      return;
    }
    const parsedPlanned = parseDecimalInput(newPlanned);
    if (parsedPlanned === null || parsedPlanned <= 0) {
      onNotify?.('La cubicación debe ser un número mayor a 0.', 'error');
      return;
    }

    setAdding(true);
    try {
      await onAddTask({
        title: cleanTitle,
        plannedQuantity: roundTaskQuantity(parsedPlanned),
        unit: newUnit.trim() || 'Unid',
      });
      setNewTitle('');
      setNewPlanned('1');
      setNewUnit('Unid');
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="rounded-xl border border-black/[0.07] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold text-[#1D1D1F]">
            Partidas y cubicación de avance
          </h4>
          <p className="mt-0.5 text-[11px] text-[#6E6E73]">
            {project.tasks.length === 0
              ? 'Agrega las partidas del proyecto con su cubicación total para medir el avance.'
              : `${completedCount} de ${project.tasks.length} partida(s) al 100%`}
          </p>
        </div>
        <span className="rounded-full bg-[#007AFF]/10 px-2.5 py-0.5 text-xs font-bold text-[#0062CC]">
          {project.progress}% general
        </span>
      </div>

      <datalist id="project-task-units">
        {APU_COMMON_UNITS.map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>

      <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
        {project.tasks.map((task) => (
          <TaskCardRow
            key={task.id}
            task={task}
            canUpdateWork={canUpdateWork}
            canEditMeta={canEditMeta}
            onUpdateTaskProgress={onUpdateTaskProgress}
            onDeleteTask={onDeleteTask}
            onNotify={onNotify}
          />
        ))}
        {project.tasks.length === 0 && (
          <p className="rounded-xl border border-dashed border-black/10 bg-[#FAFAFC] py-6 text-center text-xs text-[#8E8E93]">
            Sin partidas registradas en este proyecto.
          </p>
        )}
      </div>

      {canUpdateWork && (
        <form
          onSubmit={(e) => void handleAddSubmit(e)}
          className="mt-4 grid grid-cols-1 gap-2 border-t border-black/[0.06] pt-3.5 sm:grid-cols-12"
        >
          <div className="sm:col-span-6">
            <label className="mb-1 block text-[10px] font-semibold uppercase text-[#6E6E73]">
              Nueva partida
            </label>
            <input
              className="mac-input !py-1.5 text-xs"
              placeholder="Ej. Pavimentación radier"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[10px] font-semibold uppercase text-[#6E6E73]">
              Cubicación
            </label>
            <input
              type="text"
              inputMode="decimal"
              className="mac-input !py-1.5 text-right text-xs"
              placeholder="100"
              value={newPlanned}
              onChange={(e) => setNewPlanned(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[10px] font-semibold uppercase text-[#6E6E73]">
              Unidad
            </label>
            <input
              type="text"
              list="project-task-units"
              className="mac-input !py-1.5 text-xs"
              placeholder="m²"
              value={newUnit}
              onChange={(e) => setNewUnit(e.target.value)}
            />
          </div>
          <div className="flex items-end sm:col-span-2">
            <button
              type="submit"
              disabled={adding}
              className="mac-btn-secondary w-full justify-center !px-3 !py-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Agregar</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
