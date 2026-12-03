import React, { useState, useEffect } from 'react';
import { Hash, AlertCircle, CheckCircle2 } from 'lucide-react';
import { lettersApi } from '../../api/client';
import type { DepartmentItem, LetterSequenceConfig } from '../../api/types';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { LETTER_FIELD_CLASS, LETTER_LABEL_CLASS } from './letterUiHelpers';

interface LetterSequenceModalProps {
  isOpen: boolean;
  onClose: () => void;
  departments: DepartmentItem[];
}

export const LetterSequenceModal: React.FC<LetterSequenceModalProps> = ({
  isOpen,
  onClose,
  departments,
}) => {
  const [sequences, setSequences] = useState<LetterSequenceConfig[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [departmentId, setDepartmentId] = useState('');
  const [fiscalYear, setFiscalYear] = useState(2019);
  const [counterType, setCounterType] = useState<'INWARD' | 'OUTWARD' | 'INTERNAL_MEMO'>('OUTWARD');
  const [prefix, setPrefix] = useState('EO');
  const [formatPattern, setFormatPattern] = useState('{ORG}/{DEPT}/{YEAR}/{SEQ:04d}');

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    Promise.resolve().then(async () => {
      setIsLoading(true);
      setError(null);
      try {
        const data = await lettersApi.listSequences();
        if (!cancelled) setSequences(data);
      } catch {
        if (!cancelled) setError('Failed to load sequence configurations.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      await lettersApi.updateSequence({
        department_id: departmentId || null,
        fiscal_year: Number(fiscalYear),
        counter_type: counterType,
        prefix: prefix.trim() || undefined,
        format_pattern: formatPattern.trim(),
      });
      setSavedMsg('Sequence pattern saved successfully.');
      const updated = await lettersApi.listSequences();
      setSequences(updated);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        'Failed to update sequence format.';
      setError(typeof msg === 'string' ? msg : 'Failed to update sequence format.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      icon={<Hash className="w-5 h-5 text-slate-700" />}
      title="Reference Numbering Formats"
      description="Configure sequential reference numbering prefixes and templates per department and direction"
      maxWidth="xl"
    >
      <div className="space-y-5 max-h-[75vh] overflow-y-auto pr-1">
        {error && (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {savedMsg && (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4 p-4 rounded-xl bg-slate-50 border border-slate-200/80">
          <h4 className="text-sm font-semibold text-slate-900">Configure Format Rule</h4>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={LETTER_LABEL_CLASS}>Department</label>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className={LETTER_FIELD_CLASS}
              >
                <option value="">General Registry (Default)</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={LETTER_LABEL_CLASS}>Direction</label>
              <select
                value={counterType}
                onChange={(e) =>
                  setCounterType(e.target.value as 'INWARD' | 'OUTWARD' | 'INTERNAL_MEMO')
                }
                className={LETTER_FIELD_CLASS}
              >
                <option value="INWARD">Inward</option>
                <option value="OUTWARD">Outward</option>
                <option value="INTERNAL_MEMO">Internal Memo</option>
              </select>
            </div>

            <Input
              label="Fiscal Year (E.C.)"
              labelClassName={LETTER_LABEL_CLASS}
              type="number"
              min={2015}
              max={2050}
              value={String(fiscalYear)}
              onChange={(e) => setFiscalYear(Number(e.target.value) || 2019)}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Organization Prefix"
              labelClassName={LETTER_LABEL_CLASS}
              placeholder="e.g. EO or CBE"
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              required
            />
            <div className="sm:col-span-2">
              <Input
                label="Format Pattern"
                labelClassName={LETTER_LABEL_CLASS}
                placeholder="{ORG}/{DEPT}/{YEAR}/{SEQ:04d}"
                value={formatPattern}
                onChange={(e) => setFormatPattern(e.target.value)}
                required
              />
            </div>
          </div>

          <p className="text-[13px] text-slate-500 leading-relaxed">
            Supported tokens:{' '}
            <code className="bg-white border border-slate-200 px-1.5 py-0.5 rounded">{'{ORG}'}</code>,{' '}
            <code className="bg-white border border-slate-200 px-1.5 py-0.5 rounded">{'{DEPT}'}</code>,{' '}
            <code className="bg-white border border-slate-200 px-1.5 py-0.5 rounded">{'{YEAR}'}</code>,{' '}
            <code className="bg-white border border-slate-200 px-1.5 py-0.5 rounded">{'{SEQ:04d}'}</code>,{' '}
            <code className="bg-white border border-slate-200 px-1.5 py-0.5 rounded">{'{GEEZ_YEAR}'}</code>,{' '}
            <code className="bg-white border border-slate-200 px-1.5 py-0.5 rounded">{'{GEEZ_SEQ}'}</code>
          </p>

          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="md" isLoading={isSaving}>
              Save Sequence Rule
            </Button>
          </div>
        </form>

        <div className="space-y-2.5">
          <h4 className="text-sm font-semibold text-slate-900">Active Sequence Counters</h4>
          {isLoading ? (
            <div className="py-6 text-center text-sm text-slate-400">Loading sequences...</div>
          ) : sequences.length === 0 ? (
            <div className="py-6 text-center text-sm text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
              No custom sequence rules configured yet. Defaults are generated automatically on first letter registration.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden bg-white">
              {sequences.map((seq) => (
                <button
                  key={seq.id}
                  type="button"
                  onClick={() => {
                    setDepartmentId(seq.department_id || '');
                    setFiscalYear(seq.fiscal_year);
                    setCounterType(
                      (seq.counter_type as 'INWARD' | 'OUTWARD' | 'INTERNAL_MEMO') || 'OUTWARD'
                    );
                    setPrefix(seq.prefix);
                    setFormatPattern(seq.format_pattern);
                  }}
                  className="w-full p-3.5 flex items-center justify-between text-left hover:bg-slate-50 transition-colors"
                >
                  <div className="space-y-0.5">
                    <div className="text-sm font-medium text-slate-900">
                      {seq.department_name || 'General Registry'} • {seq.counter_type} • Year{' '}
                      {seq.fiscal_year}
                    </div>
                    <div className="text-[13px] font-mono text-slate-500">
                      {seq.format_pattern} (Prefix: {seq.prefix})
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 text-[13px] font-mono font-medium shrink-0">
                    Next #{seq.current_number + 1}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end pt-3 border-t border-slate-100">
          <Button variant="ghost" size="md" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Modal>
  );
};
