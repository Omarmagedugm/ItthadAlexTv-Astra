import React, { useEffect, useMemo, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import type { MediaItem } from '../../store';
import {
  CUSTOM_ERA_SENTINEL,
  MUSEUM_ERAS,
  isPresetMuseumEra,
  normalizeMuseumEra,
} from '../../lib/museumExhibits';
import { normalizeGalleryCategoryTitle } from '../../lib/mediaGallery';

const CUSTOM_ERAS_STORAGE_KEY = 'ittihad_museum_custom_eras';

function readStoredCustomEras(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_ERAS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((v) => normalizeMuseumEra(String(v))).filter((v) => v && !isPresetMuseumEra(v))
      : [];
  } catch {
    return [];
  }
}

interface MuseumEraFieldProps {
  value?: string;
  onChange: (nextEra: string) => void;
  mediaItems: MediaItem[];
}

export default function MuseumEraField({
  value,
  onChange,
  mediaItems,
}: MuseumEraFieldProps) {
  const [storedCustomEras, setStoredCustomEras] = useState<string[]>(() =>
    readStoredCustomEras()
  );
  const [isAddingCustom, setIsAddingCustom] = useState(false);
  const [customDraft, setCustomDraft] = useState('');

  const normalizedValue = normalizeMuseumEra(value);
  const isValueCustom = Boolean(normalizedValue) && !isPresetMuseumEra(normalizedValue);

  useEffect(() => {
    if (isValueCustom) {
      setCustomDraft(normalizedValue);
    } else if (value !== CUSTOM_ERA_SENTINEL) {
      setCustomDraft('');
    }
  }, [value, isValueCustom, normalizedValue]);

  const customEraOptions = useMemo(() => {
    const map = new Map<string, string>();
    const addEra = (raw?: string | null) => {
      const normalized = normalizeMuseumEra(raw);
      if (!normalized || isPresetMuseumEra(normalized)) return;
      const key = normalizeGalleryCategoryTitle(normalized) || normalized;
      if (!map.has(key)) map.set(key, normalized);
    };

    for (const item of mediaItems || []) addEra(item?.era);
    for (const saved of storedCustomEras) addEra(saved);
    if (isValueCustom) addEra(normalizedValue);

    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [mediaItems, storedCustomEras, isValueCustom, normalizedValue]);

  const selectValue = isAddingCustom
    ? CUSTOM_ERA_SENTINEL
    : normalizedValue;

  const commitCustomEra = () => {
    const normalized = normalizeMuseumEra(customDraft);
    if (!normalized) {
      setIsAddingCustom(false);
      setCustomDraft('');
      onChange('');
      return;
    }

    if (!isPresetMuseumEra(normalized)) {
      const nextStored = Array.from(new Set([...storedCustomEras, normalized]));
      setStoredCustomEras(nextStored);
      try {
        window.localStorage.setItem(
          CUSTOM_ERAS_STORAGE_KEY,
          JSON.stringify(nextStored)
        );
      } catch {}
    }

    onChange(normalized);
    setIsAddingCustom(false);
  };

  return (
    <div className="space-y-2">
      <label className="text-[11px] font-bold text-slate-500 dark:text-slate-300 mb-1 block">
        الحقبة الزمنية (اختياري)
      </label>

      <div className="flex items-center gap-1.5">
        <select
          className="ds-form-control flex-1 min-w-0 p-2.5 rounded-xl border border-border-light bg-white dark:bg-surface-dark dark:border-border-dark text-slate-800 dark:text-white text-xs font-bold"
          value={selectValue}
          onChange={(e) => {
            const picked = e.target.value;
            if (picked === CUSTOM_ERA_SENTINEL) {
              setIsAddingCustom(true);
              setCustomDraft(isValueCustom ? normalizedValue : '');
              return;
            }
            setIsAddingCustom(false);
            setCustomDraft('');
            onChange(picked);
          }}
        >
          <option value="">بدون حقبة محددة (يظهر في «الكل» فقط)</option>
          {MUSEUM_ERAS.map((era) => (
            <option key={era.id} value={era.id}>
              {era.label} ({era.rangeLabel})
            </option>
          ))}
          {customEraOptions.map((customEra) => (
            <option key={customEra} value={customEra}>
              {customEra} (حقبة مضافة)
            </option>
          ))}
          <option value={CUSTOM_ERA_SENTINEL}>+ إضافة حقبة زمنية جديدة…</option>
        </select>

        <button
          type="button"
          onClick={() => {
            if (isAddingCustom) {
              setIsAddingCustom(false);
              setCustomDraft('');
            } else {
              setIsAddingCustom(true);
              setCustomDraft(isValueCustom ? normalizedValue : '');
            }
          }}
          title="إضافة حقبة زمنية جديدة"
          aria-label="إضافة حقبة زمنية جديدة"
          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 text-[11px] font-bold transition-colors cursor-pointer"
        >
          {isAddingCustom ? <X size={14} /> : <Plus size={14} />}
          <span>{isAddingCustom ? 'إلغاء' : 'حقبة جديدة'}</span>
        </button>
      </div>

      {isAddingCustom && (
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={customDraft}
            onChange={(e) => {
              setCustomDraft(e.target.value);
              onChange(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitCustomEra();
              }
            }}
            placeholder="اكتب الحقبة الجديدة (مثلاً: عصر الذهبيين أو نهائي 1963)"
            className="ds-form-control flex-1 min-w-0 p-2 rounded-xl border border-amber-500/40 bg-white dark:bg-surface-dark dark:border-amber-400/40 text-slate-800 dark:text-white text-xs font-bold"
            autoFocus
          />
          <button
            type="button"
            onClick={commitCustomEra}
            className="shrink-0 inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Check size={14} />
            <span>اعتماد</span>
          </button>
        </div>
      )}
    </div>
  );
}
