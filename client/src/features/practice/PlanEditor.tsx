import { useQueryClient } from '@tanstack/react-query';
import { Coffee, GripVertical, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { Button, cx, IconButton, Select, TextField } from '@/components/ui';
import { Popover } from '@/components/ui/Popover';
import { toast } from '@/components/ui/Toast';
import { createPlan, deletePlan, invalidatePlans, updatePlan, usePlans, type PracticePlan } from './api';
import { CountField, DurationField } from './DurationField';
import { formatDuration } from './duration';
import { cleanSteps, MAX_POSES, moveStep, sameSteps, type Step } from './plan';
import s from './Practice.module.css';

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The Custom session's steps, with saved plans at the top. */
export function PlanEditor({ steps, planId, onChange }: { steps: Step[]; planId: number | null; onChange: (steps: Step[], planId: number | null) => void }) {
  const plans = usePlans().data ?? [];
  const current = plans.find((p) => p.id === planId) ?? null;
  const edited = !!current && !sameSteps(current.steps, steps);
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  const [grabbed, setGrabbed] = useState<number | null>(null);

  const setStep = (i: number, step: Step) => onChange(steps.map((x, j) => (j === i ? step : x)), planId);
  const remove = (i: number) => onChange(steps.filter((_, j) => j !== i), planId);
  const add = (step: Step) => onChange([...steps, step], planId);
  const lastPoses = [...steps].reverse().find((x) => x.type === 'poses');

  return (
    <div className={s.plan}>
      <div className={s.planHead}>
        <span className={s.label}>Plan</span>
        <div className={s.planTools}>
          <Select
            aria-label="Saved plans"
            value={current ? String(current.id) : ''}
            onChange={(e) => {
              const plan = plans.find((p) => String(p.id) === e.target.value);
              if (plan) onChange(plan.steps, plan.id);
              else onChange(steps, null);
            }}
          >
            <option value="">{plans.length ? 'Unsaved plan' : 'No saved plans yet'}</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.id === planId && edited ? ' (edited)' : ''}
              </option>
            ))}
          </Select>
          <SavePlan steps={steps} current={current} plans={plans} onSaved={(plan) => onChange(plan.steps, plan.id)} />
          {current && <DeletePlan plan={current} onDeleted={() => onChange(steps, null)} />}
        </div>
      </div>
      <ol className={s.steps}>
        {steps.map((step, i) => {
          const target = drag && drag.over === i && drag.from !== i;
          return (
            <li
              key={i}
              className={cx(s.step, step.type === 'break' && s.breakStep, drag?.from === i && s.dragging, target && (drag.from < i ? s.dropAfter : s.dropBefore))}
              data-touch-drag
              draggable={grabbed === i}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', String(i));
                setDrag({ from: i, over: i });
              }}
              onDragOver={(e) => {
                if (!drag) return;
                e.preventDefault();
                if (drag.over !== i) setDrag({ ...drag, over: i });
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (drag) onChange(moveStep(steps, drag.from, i), planId);
                setDrag(null);
              }}
              onDragEnd={() => {
                setDrag(null);
                setGrabbed(null);
              }}
            >
              <span className={s.grip} aria-hidden onPointerDown={() => setGrabbed(i)} onPointerUp={() => setGrabbed(null)}>
                <GripVertical size={14} />
              </span>
              {step.type === 'poses' ? (
                <>
                  <CountField label={`Step ${i + 1} poses`} value={step.count} max={MAX_POSES} onChange={(count) => setStep(i, { ...step, count })} />
                  <span className={s.times}>poses ×</span>
                  <DurationField label={`Step ${i + 1} time per pose`} seconds={step.seconds} onChange={(seconds) => setStep(i, { ...step, seconds })} />
                  <span className={s.stepTotal}>{formatDuration(step.count * step.seconds)}</span>
                </>
              ) : (
                <>
                  <Coffee size={15} aria-hidden className={s.breakIcon} />
                  <span>Break</span>
                  <DurationField label={`Step ${i + 1} break time`} seconds={step.seconds} onChange={(seconds) => setStep(i, { ...step, seconds })} />
                  <span className={s.stepTotal} />
                </>
              )}
              <IconButton label="Remove step" bare size="sm" onClick={() => remove(i)} disabled={steps.length === 1}>
                <X size={14} aria-hidden />
              </IconButton>
            </li>
          );
        })}
      </ol>
      <div className={s.addRow}>
        <Button variant="ghost" size="sm" icon={<Plus size={14} aria-hidden />} onClick={() => add({ type: 'poses', count: lastPoses?.type === 'poses' ? lastPoses.count : 5, seconds: lastPoses?.seconds ?? 60 })}>
          Step
        </Button>
        <Button variant="ghost" size="sm" icon={<Coffee size={14} aria-hidden />} onClick={() => add({ type: 'break', seconds: 120 })}>
          Break
        </Button>
      </div>
    </div>
  );
}

function SavePlan({ steps, current, plans, onSaved }: { steps: Step[]; current: PracticePlan | null; plans: PracticePlan[]; onSaved: (plan: PracticePlan) => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const same = plans.find((p) => p.name.trim().toLowerCase() === name.trim().toLowerCase());
  const valid = steps.some((x) => x.type === 'poses');
  const save = async (close: () => void) => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      const plan = same ? await updatePlan(same, { name: trimmed, steps: cleanSteps(steps) }) : await createPlan(trimmed, cleanSteps(steps));
      await invalidatePlans(qc);
      onSaved(plan);
      toast(same ? `Plan “${plan.name}” updated` : `Plan “${plan.name}” saved`);
      close();
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Popover
      align="right"
      onOpenChange={(open) => open && setName(current?.name ?? '')}
      trigger={({ toggle, open }) => (
        <Button onClick={toggle} aria-expanded={open} disabled={!valid}>
          Save plan…
        </Button>
      )}
    >
      {(close) => (
        <form
          className={s.savePlan}
          onSubmit={(e) => {
            e.preventDefault();
            void save(close);
          }}
        >
          <TextField label="Plan name" showLabel value={name} onChange={(e) => setName(e.target.value)} maxLength={128} placeholder="e.g. Warm-up to long poses" autoFocus />
          {same && <p className={s.hint}>Replaces the saved plan “{same.name}”.</p>}
          <Button type="submit" variant="primary" disabled={!name.trim() || busy}>
            {same ? 'Replace' : 'Save'}
          </Button>
        </form>
      )}
    </Popover>
  );
}

function DeletePlan({ plan, onDeleted }: { plan: PracticePlan; onDeleted: () => void }) {
  const qc = useQueryClient();
  return (
    <IconButton
      label={`Delete the plan “${plan.name}”`}
      onClick={async () => {
        if (!window.confirm(`Delete the plan “${plan.name}”? The steps stay here until you change them.`)) return;
        try {
          await deletePlan(plan);
          await invalidatePlans(qc);
          onDeleted();
        } catch (e) {
          toast(errorText(e), 'error');
        }
      }}
    >
      <Trash2 size={15} aria-hidden />
    </IconButton>
  );
}
