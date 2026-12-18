import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  deleteDoc,
  doc,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertTriangle,
  CloudUpload,
  ExternalLink,
  ImageOff,
  ImagePlus,
  Link2,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  cleanFirestoreData,
  db,
  handleFirestoreError,
  OperationType,
} from '../../lib/firebase';
import { logAdminActivity } from '../../lib/auditLogger';
import { ITTIHAD_PLAYERS } from '../../data/ittihadPlayers';
import {
  POSITION_LABELS_AR,
  POSITION_ORDER,
} from '../../lib/sportscoreNormalize';
import type { TeamPlayer, TeamPlayerPosition } from '../../lib/teamData';
import {
  buildTeamPlayerPayload,
  clearTeamPlayersCache,
  fetchManagedTeamPlayers,
  slugifyPlayerName,
  sortTeamPlayers,
  TEAM_PLAYERS_COLLECTION,
} from '../../lib/teamPlayersService';
import ImageUploader from '../ImageUploader';

const GREEN = '#0B3D2E';

interface PlayerFormState {
  name: string;
  englishName: string;
  jerseyNumber: string;
  position: TeamPlayerPosition;
  photoUrl: string;
  profileUrl: string;
  country: string;
  age: string;
  heightCm: string;
  order: string;
}

const EMPTY_FORM: PlayerFormState = {
  name: '',
  englishName: '',
  jerseyNumber: '',
  position: 'midfielder',
  photoUrl: '',
  profileUrl: '',
  country: '',
  age: '',
  heightCm: '',
  order: '',
};

function playerToForm(player: TeamPlayer): PlayerFormState {
  return {
    name: player.name || '',
    englishName: player.englishName || '',
    jerseyNumber: player.jerseyNumber !== undefined ? String(player.jerseyNumber) : '',
    position: player.position || 'other',
    photoUrl: player.photoUrl || '',
    profileUrl: player.profileUrl || '',
    country: player.country || '',
    age: player.age !== undefined ? String(player.age) : '',
    heightCm: player.heightCm !== undefined ? String(player.heightCm) : '',
    order: player.order !== undefined ? String(player.order) : '',
  };
}

function PlayerThumb({
  src,
  alt,
  className = 'h-full w-full',
}: {
  src?: string;
  alt: string;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [src]);

  if (!src || broken) {
    return (
      <div
        role="img"
        aria-label={`بدون صورة للاعب ${alt}`}
        className={`${className} flex flex-col items-center justify-center gap-1 text-emerald-100/85`}
        style={{ background: `linear-gradient(155deg, ${GREEN}, #145e46)` }}
      >
        <UserRound className="h-9 w-9 opacity-80" strokeWidth={1.5} />
        <span className="text-[10px] font-semibold opacity-75">بدون صورة</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className={`${className} object-cover object-top`}
    />
  );
}

const AdminTeamManager: React.FC = () => {
  const [players, setPlayers] = useState<TeamPlayer[]>([]);
  const [dataSource, setDataSource] = useState<'firestore' | 'cache' | 'default'>('default');
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [positionFilter, setPositionFilter] = useState<'all' | TeamPlayerPosition>('all');
  const [missingPhotoOnly, setMissingPhotoOnly] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingPlayer, setEditingPlayer] = useState<TeamPlayer | null>(null);
  const [photoMode, setPhotoMode] = useState<'upload' | 'url'>('upload');
  const [form, setForm] = useState<PlayerFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const [confirmDeletePlayer, setConfirmDeletePlayer] = useState<TeamPlayer | null>(null);

  const loadPlayers = useCallback(async (showToast = false) => {
    setLoading(true);
    try {
      const result = await fetchManagedTeamPlayers({ bypassCache: true });
      setPlayers(result.players);
      setDataSource(result.source);
      if (showToast) {
        toast.success('تم تحديث قائمة اللاعبين');
      }
    } catch {
      toast.error('تعذر تحميل قائمة اللاعبين');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlayers(false);
  }, [loadPlayers]);

  useEffect(() => {
    if (!modalOpen && !confirmDeletePlayer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmDeletePlayer && !deleting) setConfirmDeletePlayer(null);
        else if (modalOpen && !saving) setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, confirmDeletePlayer, saving, deleting]);

  const counts = useMemo(() => {
    const byPos: Record<TeamPlayerPosition, number> = {
      goalkeeper: 0,
      defender: 0,
      midfielder: 0,
      forward: 0,
      other: 0,
    };
    let missingPhotos = 0;
    for (const p of players) {
      byPos[p.position] = (byPos[p.position] ?? 0) + 1;
      if (!p.photoUrl) missingPhotos += 1;
    }
    return { total: players.length, byPos, missingPhotos };
  }, [players]);

  const filteredPlayers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return players.filter((p) => {
      if (positionFilter !== 'all' && p.position !== positionFilter) return false;
      if (missingPhotoOnly && Boolean(p.photoUrl)) return false;
      if (!q) return true;
      const hay = `${p.name} ${p.englishName || ''} ${p.country || ''} ${p.jerseyNumber ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [players, searchQuery, positionFilter, missingPhotoOnly]);

  const openAddModal = () => {
    setEditingPlayer(null);
    setForm({
      ...EMPTY_FORM,
      position: positionFilter === 'all' ? 'midfielder' : positionFilter,
    });
    setPhotoMode('upload');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (player: TeamPlayer) => {
    setEditingPlayer(player);
    setForm(playerToForm(player));
    setPhotoMode(player.photoUrl ? 'url' : 'upload');
    setFormError(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    if (saving) return;
    setModalOpen(false);
    setEditingPlayer(null);
    setFormError(null);
  };

  /** Writes all bundled players into Firestore in one batch when migrating from default list. */
  const seedBundledPlayers = async (options?: {
    excludeId?: string;
    override?: { id: string; data: Omit<TeamPlayer, 'id'> };
    extra?: { id: string; data: Omit<TeamPlayer, 'id'> };
  }): Promise<TeamPlayer[]> => {
    const batch = writeBatch(db);
    const nextList: TeamPlayer[] = [];
    const nowIso = new Date().toISOString();

    for (const [idx, base] of ITTIHAD_PLAYERS.entries()) {
      if (options?.excludeId && base.id === options.excludeId) continue;

      if (options?.override && base.id === options.override.id) {
        const clean = cleanFirestoreData(options.override.data);
        batch.set(doc(db, TEAM_PLAYERS_COLLECTION, base.id), clean);
        nextList.push({ ...(clean as Omit<TeamPlayer, 'id'>), id: base.id });
        continue;
      }

      const { id, ...rest } = base;
      const clean = cleanFirestoreData({
        ...rest,
        order: rest.order ?? idx + 1,
        createdAt: rest.createdAt ?? nowIso,
        updatedAt: nowIso,
      });
      batch.set(doc(db, TEAM_PLAYERS_COLLECTION, id), clean);
      nextList.push({ ...(clean as Omit<TeamPlayer, 'id'>), id });
    }

    if (options?.extra) {
      const clean = cleanFirestoreData(options.extra.data);
      batch.set(doc(db, TEAM_PLAYERS_COLLECTION, options.extra.id), clean);
      nextList.push({ ...(clean as Omit<TeamPlayer, 'id'>), id: options.extra.id });
    }

    await batch.commit();
    return sortTeamPlayers(nextList);
  };

  const handleImportCurrentSquad = async () => {
    if (importing) return;
    setImporting(true);
    try {
      const imported = await seedBundledPlayers();
      clearTeamPlayersCache();
      setPlayers(imported);
      setDataSource('firestore');
      await logAdminActivity({
        action: 'create',
        collectionName: TEAM_PLAYERS_COLLECTION,
        itemId: 'bulk_import',
        itemTitle: `استيراد قائمة الفريق الأول (${imported.length} لاعب)`,
        details: 'تم نقل قائمة اللاعبين الحالية إلى السحابة لإتاحتها للتعديل المباشر',
      });
      toast.success(`تم استيراد ${imported.length} لاعب إلى السحابة بنجاح`);
    } catch (err: any) {
      handleFirestoreError(err, OperationType.WRITE, TEAM_PLAYERS_COLLECTION);
      toast.error(
        err?.code === 'permission-denied'
          ? 'ليست لديك صلاحية تعديل قائمة الفريق الأول'
          : 'فشل استيراد اللاعبين، حاول مرة أخرى',
      );
    } finally {
      setImporting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const orderNum =
      form.order.trim() !== '' && Number.isInteger(Number(form.order))
        ? Number(form.order)
        : editingPlayer?.order;

    const { error, payload } = buildTeamPlayerPayload({
      name: form.name,
      englishName: form.englishName,
      jerseyNumber: form.jerseyNumber,
      position: form.position,
      photoUrl: form.photoUrl,
      profileUrl: form.profileUrl,
      country: form.country,
      age: form.age,
      heightCm: form.heightCm,
      order: orderNum,
      existingCreatedAt: editingPlayer?.createdAt,
    });

    if (error || !payload) {
      setFormError(error || 'بيانات اللاعب غير صالحة');
      return;
    }

    setFormError(null);
    setSaving(true);

    try {
      const docId =
        editingPlayer?.id ||
        `player-${slugifyPlayerName(payload.englishName || payload.name)}-${Date.now().toString(36)}`;
      const cleanPayload = cleanFirestoreData(payload) as Omit<TeamPlayer, 'id'>;

      if (dataSource === 'default') {
        const nextList = await seedBundledPlayers(
          editingPlayer
            ? { override: { id: docId, data: cleanPayload } }
            : { extra: { id: docId, data: cleanPayload } },
        );
        clearTeamPlayersCache();
        setPlayers(nextList);
        setDataSource('firestore');
      } else {
        await setDoc(doc(db, TEAM_PLAYERS_COLLECTION, docId), cleanPayload);
        clearTeamPlayersCache();
        setPlayers((prev) => {
          const updatedItem: TeamPlayer = { ...cleanPayload, id: docId };
          const exists = prev.some((p) => p.id === docId);
          return sortTeamPlayers(
            exists ? prev.map((p) => (p.id === docId ? updatedItem : p)) : [...prev, updatedItem],
          );
        });
      }

      await logAdminActivity({
        action: editingPlayer ? 'update' : 'create',
        collectionName: TEAM_PLAYERS_COLLECTION,
        itemId: docId,
        itemTitle: cleanPayload.name,
        itemThumbnail: cleanPayload.photoUrl,
        itemData: cleanPayload,
        details: editingPlayer
          ? `تعديل بيانات اللاعب ${cleanPayload.name}`
          : `إضافة لاعب جديد: ${cleanPayload.name}`,
      });

      toast.success(editingPlayer ? 'تم حفظ تعديلات اللاعب بنجاح' : 'تمت إضافة اللاعب بنجاح');
      setModalOpen(false);
      setEditingPlayer(null);
    } catch (err: any) {
      handleFirestoreError(err, OperationType.WRITE, `${TEAM_PLAYERS_COLLECTION}/${editingPlayer?.id || 'new'}`);
      const msg =
        err?.code === 'permission-denied'
          ? 'ليست لديك صلاحية الحفظ — تأكد من نشر قواعد الأمان أو حساب المشرف'
          : 'تعذر حفظ بيانات اللاعب، حاول مرة أخرى';
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeletePlayer || deleting) return;
    const target = confirmDeletePlayer;
    setDeleting(true);
    try {
      if (dataSource === 'default') {
        const nextList = await seedBundledPlayers({ excludeId: target.id });
        clearTeamPlayersCache();
        setPlayers(nextList);
        setDataSource('firestore');
      } else {
        await deleteDoc(doc(db, TEAM_PLAYERS_COLLECTION, target.id));
        clearTeamPlayersCache();
        setPlayers((prev) => prev.filter((p) => p.id !== target.id));
      }

      await logAdminActivity({
        action: 'delete',
        collectionName: TEAM_PLAYERS_COLLECTION,
        itemId: target.id,
        itemTitle: target.name,
        itemThumbnail: target.photoUrl,
        itemData: target,
        details: `حذف اللاعب ${target.name} من قائمة الفريق الأول`,
      });

      toast.success(`تم حذف ${target.name} من القائمة`);
      setConfirmDeletePlayer(null);
    } catch (err: any) {
      handleFirestoreError(err, OperationType.DELETE, `${TEAM_PLAYERS_COLLECTION}/${target.id}`);
      toast.error(
        err?.code === 'permission-denied'
          ? 'ليست لديك صلاحية حذف اللاعبين'
          : 'تعذر حذف اللاعب، حاول مرة أخرى',
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div dir="rtl" className="space-y-5">
      {/* Header Banner */}
      <div
        className="relative overflow-hidden rounded-2xl p-5 text-white shadow-sm"
        style={{ background: `linear-gradient(135deg, ${GREEN} 0%, #0f523e 65%, #072418 100%)` }}
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#b9df71]">إدارة صفحة الفريق الأول</p>
            <h2 className="mt-0.5 flex items-center gap-2 text-lg font-extrabold sm:text-xl">
              <Users className="h-5 w-5 text-[#b9df71]" />
              قائمة لاعبي الاتحاد السكندري
            </h2>
            <p className="mt-1 text-xs text-emerald-50/85">
              إضافة، تعديل، وحذف اللاعبين وتحديث الأسماء والأرقام والمراكز والصور (رفع مباشر أو رابط).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => loadPlayers(true)}
              disabled={loading}
              className="ds-control inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2.5 text-xs font-bold text-white transition hover:bg-white/25 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              تحديث
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="ds-control inline-flex items-center gap-1.5 rounded-xl bg-[#b9df71] px-4 py-2.5 text-xs font-extrabold text-[#072418] shadow-sm transition hover:bg-[#c8e989]"
            >
              <Plus className="h-4 w-4" />
              إضافة لاعب جديد
            </button>
          </div>
        </div>

        {/* Summary Counters */}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
          <button
            type="button"
            onClick={() => {
              setPositionFilter('all');
              setMissingPhotoOnly(false);
            }}
            className="rounded-xl bg-white/10 px-3 py-2 text-center transition hover:bg-white/20"
          >
            <div className="text-lg font-black text-white">{counts.total}</div>
            <div className="text-[11px] font-bold text-emerald-100/85">إجمالي القائمة</div>
          </button>
          {(['goalkeeper', 'defender', 'midfielder', 'forward'] as TeamPlayerPosition[]).map((pos) => (
            <button
              key={pos}
              type="button"
              onClick={() => {
                setPositionFilter(pos);
                setMissingPhotoOnly(false);
              }}
              className={`rounded-xl px-3 py-2 text-center transition ${
                positionFilter === pos && !missingPhotoOnly
                  ? 'bg-white text-[#0B3D2E]'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <div className="text-lg font-black">{counts.byPos[pos]}</div>
              <div className="text-[11px] font-bold opacity-85">{POSITION_LABELS_AR[pos]}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Default Source Import Notice */}
      {!loading && dataSource === 'default' && (
        <div className="ds-content-card flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/35 dark:text-amber-100 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="text-xs leading-relaxed">
              <p className="font-extrabold">القائمة المعروضة حالياً هي النسخة الافتراضية ({ITTIHAD_PLAYERS.length} لاعب)</p>
              <p className="mt-0.5 opacity-85">
                اضغط استيراد لنقلها إلى قاعدة البيانات السحابية، أو عند تعديل/إضافة/حذف أي لاعب سيتم نقل القائمة تلقائياً دون فقدان أي لاعب.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleImportCurrentSquad}
            disabled={importing}
            className="ds-control inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-amber-700 disabled:opacity-60"
          >
            {importing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CloudUpload className="h-4 w-4" />
            )}
            استيراد القائمة الحالية ({ITTIHAD_PLAYERS.length} لاعب) إلى السحابة
          </button>
        </div>
      )}

      {/* Search & Filters */}
      <div className="ds-content-card space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-card-dark">
        <div className="relative">
          <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث بالاسم العربي أو الإنجليزي أو رقم القميص أو الجنسية..."
            className="ds-form-control w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-4 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B3D2E] focus:outline-none dark:border-white/10 dark:bg-surface-dark dark:text-white"
          />
        </div>

        <div className="no-scrollbar flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPositionFilter('all')}
            className={`ds-control rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              positionFilter === 'all'
                ? 'bg-[#0B3D2E] text-white'
                : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-surface-dark dark:text-slate-200'
            }`}
          >
            الكل ({counts.total})
          </button>
          {POSITION_ORDER.filter((pos) => counts.byPos[pos] > 0 || pos !== 'other').map((pos) => (
            <button
              key={pos}
              type="button"
              onClick={() => setPositionFilter(pos)}
              className={`ds-control rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                positionFilter === pos
                  ? 'bg-[#0B3D2E] text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-surface-dark dark:text-slate-200'
              }`}
            >
              {POSITION_LABELS_AR[pos]} ({counts.byPos[pos]})
            </button>
          ))}
          <button
            type="button"
            onClick={() => setMissingPhotoOnly((prev) => !prev)}
            className={`ds-control inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              missingPhotoOnly
                ? 'bg-rose-600 text-white'
                : 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-300'
            }`}
          >
            <ImageOff className="h-3.5 w-3.5" />
            بدون صورة ({counts.missingPhotos})
          </button>
        </div>
      </div>

      {/* Players Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <div
              key={i}
              className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-slate-100 dark:border-white/10 dark:bg-card-dark"
            />
          ))}
        </div>
      ) : filteredPlayers.length === 0 ? (
        <div className="ds-content-card rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-white/15 dark:bg-card-dark">
          <Users className="mx-auto mb-2 h-8 w-8 text-slate-400" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            لا يوجد لاعبون مطابقون للبحث أو الفلتر الحالي
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setPositionFilter('all');
              setMissingPhotoOnly(false);
            }}
            className="ds-control mt-3 rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200 dark:bg-surface-dark dark:text-slate-200"
          >
            إظهار كل اللاعبين
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredPlayers.map((player) => (
            <article
              key={player.id}
              className="ds-content-card flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:border-[#0B3D2E]/40 dark:border-white/10 dark:bg-card-dark"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-surface-dark">
                <PlayerThumb src={player.photoUrl} alt={player.name} />
                <span
                  className="absolute right-2 top-2 rounded-lg px-2 py-0.5 text-[10px] font-bold text-white shadow-sm"
                  style={{ background: 'rgba(11, 61, 46, 0.9)' }}
                >
                  {player.positionLabelAr || POSITION_LABELS_AR[player.position]}
                </span>
                {player.jerseyNumber !== undefined && (
                  <span
                    dir="ltr"
                    className="absolute left-2 top-2 flex h-7 min-w-[28px] items-center justify-center rounded-lg bg-white/95 px-1.5 text-xs font-black text-[#0B3D2E] shadow-sm dark:bg-[#072418]/95 dark:text-[#b9df71]"
                  >
                    #{player.jerseyNumber}
                  </span>
                )}
              </div>

              <div className="flex flex-1 flex-col gap-2 p-3">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
                    {player.name}
                  </h3>
                  {player.englishName && player.englishName !== player.name && (
                    <p
                      dir="ltr"
                      className="truncate text-right text-[11px] font-medium text-slate-500 dark:text-slate-400"
                    >
                      {player.englishName}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                  {player.country && (
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold dark:bg-surface-dark">
                      {player.country}
                    </span>
                  )}
                  {player.age !== undefined && (
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold dark:bg-surface-dark">
                      {player.age} سنة
                    </span>
                  )}
                  {player.heightCm !== undefined && (
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold dark:bg-surface-dark">
                      {player.heightCm} سم
                    </span>
                  )}
                  {player.profileUrl && (
                    <a
                      href={player.profileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 rounded-md bg-emerald-50 px-2 py-0.5 font-bold text-[#0B3D2E] hover:underline dark:bg-emerald-500/15 dark:text-emerald-300"
                    >
                      ملف
                      <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  )}
                </div>

                <div className="mt-auto flex items-center gap-2 border-t border-slate-100 pt-2.5 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => openEditModal(player)}
                    className="ds-control flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0B3D2E]/10 py-2 text-xs font-extrabold text-[#0B3D2E] transition hover:bg-[#0B3D2E] hover:text-white dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-600 dark:hover:text-white"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    تعديل
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePlayer(player)}
                    aria-label={`حذف ${player.name}`}
                    className="ds-control flex items-center justify-center rounded-xl bg-rose-50 px-3 py-2 text-rose-600 transition hover:bg-rose-600 hover:text-white dark:bg-rose-500/15 dark:text-rose-400 dark:hover:bg-rose-600 dark:hover:text-white"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Add / Edit Player Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-4"
          onClick={closeModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editingPlayer ? 'تعديل بيانات اللاعب' : 'إضافة لاعب جديد'}
            dir="rtl"
            className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-card-dark"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-white/10">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                {editingPlayer ? `تعديل اللاعب: ${editingPlayer.name}` : 'إضافة لاعب جديد'}
              </h3>
              <button
                type="button"
                onClick={closeModal}
                disabled={saving}
                aria-label="إغلاق"
                className="ds-control rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSave} className="flex flex-1 flex-col overflow-y-auto">
              <div className="space-y-5 p-5">
                {formError && (
                  <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200">
                    {formError}
                  </div>
                )}

                {/* Photo Section */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-surface-dark/60">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                    {/* Preview */}
                    <div className="mx-auto flex shrink-0 flex-col items-center gap-2 sm:mx-0">
                      <div className="h-28 w-28 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-card-dark">
                        <PlayerThumb src={form.photoUrl.trim()} alt={form.name || 'اللاعب'} />
                      </div>
                      {form.photoUrl.trim() && (
                        <button
                          type="button"
                          onClick={() => setForm((prev) => ({ ...prev, photoUrl: '' }))}
                          className="text-[11px] font-bold text-rose-600 hover:underline dark:text-rose-400"
                        >
                          مسح الصورة
                        </button>
                      )}
                    </div>

                    {/* Upload or URL controls */}
                    <div className="flex-1 space-y-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPhotoMode('upload')}
                          className={`ds-control inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                            photoMode === 'upload'
                              ? 'bg-[#0B3D2E] text-white'
                              : 'border border-slate-200 bg-white text-slate-700 dark:border-white/10 dark:bg-card-dark dark:text-slate-200'
                          }`}
                        >
                          <ImagePlus className="h-3.5 w-3.5" />
                          رفع صورة من الجهاز
                        </button>
                        <button
                          type="button"
                          onClick={() => setPhotoMode('url')}
                          className={`ds-control inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                            photoMode === 'url'
                              ? 'bg-[#0B3D2E] text-white'
                              : 'border border-slate-200 bg-white text-slate-700 dark:border-white/10 dark:bg-card-dark dark:text-slate-200'
                          }`}
                        >
                          <Link2 className="h-3.5 w-3.5" />
                          رابط صورة (URL)
                        </button>
                      </div>

                      {photoMode === 'upload' ? (
                        <div className="space-y-2">
                          <ImageUploader
                            folderName="team_players"
                            showPreview={false}
                            buttonText="اختر صورة اللاعب لرفعها"
                            className="!items-start"
                            buttonClassName="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0B3D2E] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#0e523d] cursor-pointer"
                            onUploadSuccess={(url) => {
                              setForm((prev) => ({ ...prev, photoUrl: url }));
                              toast.success('تم رفع صورة اللاعب بنجاح');
                            }}
                            onError={(err) => toast.error(err || 'فشل رفع الصورة')}
                          />
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            يتم ضغط الصورة تلقائياً لتسريع تحميل صفحة الفريق.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                            رابط الصورة الخارجي
                          </label>
                          <input
                            type="url"
                            dir="ltr"
                            value={form.photoUrl}
                            onChange={(e) => setForm((prev) => ({ ...prev, photoUrl: e.target.value }))}
                            placeholder="https://example.com/player.png"
                            className="ds-form-control w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B3D2E] focus:outline-none dark:border-white/10 dark:bg-card-dark dark:text-white"
                          />
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            الصق أي رابط صورة مباشر يبدأ بـ https:// (بما في ذلك روابط Sofascore).
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Main Details */}
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                      اسم اللاعب بالعربي <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={form.name}
                      onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                      placeholder="مثال: محمود علاء"
                      className="ds-form-control w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-[#0B3D2E] focus:outline-none dark:border-white/10 dark:bg-surface-dark dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                      الاسم بالإنجليزية (اختياري)
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={form.englishName}
                      onChange={(e) => setForm((prev) => ({ ...prev, englishName: e.target.value }))}
                      placeholder="Mahmoud Alaa"
                      className="ds-form-control w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-[#0B3D2E] focus:outline-none dark:border-white/10 dark:bg-surface-dark dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                      المركز <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={form.position}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, position: e.target.value as TeamPlayerPosition }))
                      }
                      className="ds-form-control w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-[#0B3D2E] focus:outline-none dark:border-white/10 dark:bg-surface-dark dark:text-white"
                    >
                      {POSITION_ORDER.map((pos) => (
                        <option key={pos} value={pos}>
                          {POSITION_LABELS_AR[pos]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                      رقم القميص
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={999}
                      dir="ltr"
                      value={form.jerseyNumber}
                      onChange={(e) => setForm((prev) => ({ ...prev, jerseyNumber: e.target.value }))}
                      placeholder="10"
                      className="ds-form-control w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-[#0B3D2E] focus:outline-none dark:border-white/10 dark:bg-surface-dark dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                      الجنسية
                    </label>
                    <input
                      type="text"
                      value={form.country}
                      onChange={(e) => setForm((prev) => ({ ...prev, country: e.target.value }))}
                      placeholder="مصر"
                      className="ds-form-control w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-[#0B3D2E] focus:outline-none dark:border-white/10 dark:bg-surface-dark dark:text-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                        العمر
                      </label>
                      <input
                        type="number"
                        min={10}
                        max={65}
                        dir="ltr"
                        value={form.age}
                        onChange={(e) => setForm((prev) => ({ ...prev, age: e.target.value }))}
                        placeholder="25"
                        className="ds-form-control w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-[#0B3D2E] focus:outline-none dark:border-white/10 dark:bg-surface-dark dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                        الطول (سم)
                      </label>
                      <input
                        type="number"
                        min={120}
                        max={240}
                        dir="ltr"
                        value={form.heightCm}
                        onChange={(e) => setForm((prev) => ({ ...prev, heightCm: e.target.value }))}
                        placeholder="182"
                        className="ds-form-control w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-[#0B3D2E] focus:outline-none dark:border-white/10 dark:bg-surface-dark dark:text-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                      ترتيب الظهور (اختياري)
                    </label>
                    <input
                      type="number"
                      dir="ltr"
                      value={form.order}
                      onChange={(e) => setForm((prev) => ({ ...prev, order: e.target.value }))}
                      placeholder="1"
                      className="ds-form-control w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-[#0B3D2E] focus:outline-none dark:border-white/10 dark:bg-surface-dark dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                      رابط الملف الشخصي (Sofascore)
                    </label>
                    <input
                      type="url"
                      dir="ltr"
                      value={form.profileUrl}
                      onChange={(e) => setForm((prev) => ({ ...prev, profileUrl: e.target.value }))}
                      placeholder="https://www.sofascore.com/..."
                      className="ds-form-control w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 focus:border-[#0B3D2E] focus:outline-none dark:border-white/10 dark:bg-surface-dark dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/70 px-5 py-3.5 dark:border-white/10 dark:bg-surface-dark/60">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={saving}
                  className="ds-control rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-white/10 dark:bg-card-dark dark:text-slate-200"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="ds-control inline-flex items-center gap-2 rounded-xl bg-[#0B3D2E] px-5 py-2.5 text-xs font-extrabold text-white transition hover:bg-[#0e523d] disabled:opacity-60"
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editingPlayer ? 'حفظ التعديلات' : 'إضافة اللاعب'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeletePlayer && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => !deleting && setConfirmDeletePlayer(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            dir="rtl"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-card-dark"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  تأكيد حذف اللاعب
                </h3>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  هل أنت متأكد من إزالة <strong>{confirmDeletePlayer.name}</strong> من قائمة الفريق الأول؟
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeletePlayer(null)}
                disabled={deleting}
                className="ds-control rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:text-slate-200"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="ds-control inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                نعم، احذف اللاعب
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminTeamManager;
