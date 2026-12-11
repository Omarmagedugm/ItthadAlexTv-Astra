import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Images,
  Link2,
  Loader2,
  Star,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { uploadImage } from '../../lib/firebase';
import { compressImage, isLogoAsset } from '../../lib/imageCompressor';
import { getOptimizedImage } from '../../lib/cloudinary';
import { removeMediaImageAt, reorderMediaImages } from '../../lib/mediaGallery';

interface MultiImageManagerProps {
  images: string[];
  onChange: (nextImages: string[]) => void;
  onUploadingChange?: (isUploading: boolean) => void;
  folderName?: string;
}

export default function MultiImageManager({
  images,
  onChange,
  onUploadingChange,
  folderName = 'admin_media_gallery',
}: MultiImageManagerProps) {
  const [pendingUploads, setPendingUploads] = useState(0);
  const [urlInput, setUrlInput] = useState('');
  const [inputMode, setInputMode] = useState<'upload' | 'url'>('upload');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const latestImagesRef = useRef<string[]>(images);

  useEffect(() => {
    latestImagesRef.current = images;
  }, [images]);

  useEffect(() => {
    onUploadingChange?.(pendingUploads > 0);
  }, [pendingUploads, onUploadingChange]);

  const commitImages = (updater: (current: string[]) => string[]) => {
    const next = updater(latestImagesRef.current);
    latestImagesRef.current = next;
    onChange(next);
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (files.length === 0) return;

    setPendingUploads((prev) => prev + files.length);

    let successCount = 0;
    for (const file of files) {
      try {
        let fileToUpload: File | Blob = file;
        const isLogo = isLogoAsset(file.name, folderName);
        if (!isLogo) {
          try {
            const compressed = await compressImage(file, {
              quality: 0.82,
              maxDimension: 1440,
              format: 'auto',
              preserveTransparency: true,
              folderName,
            });
            if (compressed.compressedSize < file.size) {
              fileToUpload = compressed.file;
            }
          } catch {
            fileToUpload = file;
          }
        }

        const uploadedUrl = await uploadImage(fileToUpload, folderName, file.name);
        if (uploadedUrl && uploadedUrl.trim() !== '') {
          const clean = uploadedUrl.trim();
          commitImages((current) => (current.includes(clean) ? current : [...current, clean]));
          successCount += 1;
        }
      } catch (err) {
        console.error('Multi-image upload error:', err);
        toast.error(`تعذر رفع الصورة: ${file.name}`);
      } finally {
        setPendingUploads((prev) => Math.max(0, prev - 1));
      }
    }

    if (successCount > 0) {
      toast.success(
        successCount === 1
          ? 'تم رفع الصورة وإضافتها بنجاح'
          : `تم رفع وإضافة ${successCount} صور بنجاح`
      );
    }
  };

  const handleAddByUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    if (images.includes(trimmed)) {
      toast('هذه الصورة مضافة بالفعل');
      setUrlInput('');
      return;
    }
    commitImages((current) => [...current, trimmed]);
    setUrlInput('');
  };

  const handleMove = (fromIdx: number, toIdx: number) => {
    commitImages((current) => reorderMediaImages(current, fromIdx, toIdx));
  };

  const handleMakeCover = (idx: number) => {
    if (idx <= 0) return;
    commitImages((current) => reorderMediaImages(current, idx, 0));
  };

  const handleRemove = (idx: number) => {
    commitImages((current) => removeMediaImageAt(current, idx));
  };

  return (
    <div className="ds-content-card space-y-3 bg-slate-50/70 dark:bg-white/5 p-3.5 rounded-xl border border-slate-200/80 dark:border-white/10">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Images size={16} className="text-primary shrink-0" />
          <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
            صور العنصر / الألبوم ({images.length})
          </label>
        </div>

        <div className="ds-content-card flex gap-1 bg-white dark:bg-surface-dark p-1 rounded-lg border border-slate-200 dark:border-border-dark">
          <button
            type="button"
            onClick={() => setInputMode('upload')}
            className={`ds-control text-[11px] font-bold px-2.5 py-1 rounded-md transition-all flex items-center gap-1 ${
              inputMode === 'upload'
                ? 'bg-primary text-white shadow-sm'
                : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <ImagePlus size={12} />
            <span>رفع صور</span>
          </button>
          <button
            type="button"
            onClick={() => setInputMode('url')}
            className={`ds-control text-[11px] font-bold px-2.5 py-1 rounded-md transition-all flex items-center gap-1 ${
              inputMode === 'url'
                ? 'bg-primary text-white shadow-sm'
                : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Link2 size={12} />
            <span>رابط صورة</span>
          </button>
        </div>
      </div>

      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
        الصورة الأولى (#1) هي الغلاف الذي يظهر في الشبكة. يمكنك رفع عدة صور معاً أو إعادة ترتيبها وحذف أي صورة.
      </p>

      {inputMode === 'upload' ? (
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleFilesSelected}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="ds-control w-full flex flex-col items-center justify-center gap-2 py-5 px-4 rounded-xl border-2 border-dashed border-primary/35 bg-white dark:bg-surface-dark hover:bg-primary/5 transition-all cursor-pointer"
          >
            {pendingUploads > 0 ? (
              <>
                <Loader2 size={24} className="animate-spin text-primary" />
                <span className="text-xs font-bold text-primary">
                  جاري رفع {pendingUploads} صورة... يرجى الانتظار قبل الحفظ
                </span>
              </>
            ) : (
              <>
                <ImagePlus size={22} className="text-primary" />
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  اختر صورة أو عدة صور من جهازك
                </span>
                <span className="text-[11px] font-bold text-slate-400">
                  يدعم اختيار أكثر من صورة للتيشيرت الواحد (أمام، خلف، تفاصيل)
                </span>
              </>
            )}
          </button>
        </div>
      ) : (
        <div className="flex gap-2">
          <input
            type="url"
            placeholder="https://example.com/jersey-front.jpg"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddByUrl();
              }
            }}
            className="ds-form-control flex-1 p-2.5 rounded-xl border border-border-light bg-white dark:bg-surface-dark dark:border-border-dark text-xs font-mono text-left dir-ltr focus:border-primary outline-none"
          />
          <button
            type="button"
            disabled={!urlInput.trim()}
            onClick={handleAddByUrl}
            className="ds-control px-3.5 py-2.5 rounded-xl bg-primary text-white text-xs font-bold disabled:opacity-40 hover:bg-primary-dark shrink-0"
          >
            + إضافة
          </button>
        </div>
      )}

      {images.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          {images.map((imgUrl, idx) => {
            const isCover = idx === 0;
            return (
              <div
                key={`${imgUrl}-${idx}`}
                className={`relative rounded-xl overflow-hidden border bg-white dark:bg-surface-dark shadow-sm flex flex-col ${
                  isCover
                    ? 'border-primary ring-2 ring-primary/25'
                    : 'border-border-light dark:border-border-dark'
                }`}
              >
                <div className="relative aspect-[4/3] bg-slate-900 overflow-hidden">
                  <img
                    src={getOptimizedImage(imgUrl, 400) || imgUrl}
                    alt={`صورة ${idx + 1}`}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <span
                    className={`absolute top-1.5 right-1.5 px-2 py-0.5 rounded-md text-[10px] font-extrabold shadow ${
                      isCover
                        ? 'bg-primary text-white'
                        : 'bg-black/70 text-white/90'
                    }`}
                  >
                    {isCover ? 'الغلاف #1' : `#${idx + 1}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemove(idx)}
                    aria-label={`حذف الصورة ${idx + 1}`}
                    title="حذف هذه الصورة"
                    className="ds-control absolute top-1.5 left-1.5 w-7 h-7 rounded-lg bg-red-600/90 hover:bg-red-700 text-white flex items-center justify-center shadow transition-transform active:scale-95"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-1 p-1.5 bg-slate-50 dark:bg-card-dark border-t border-border-light dark:border-border-dark">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, idx - 1)}
                      aria-label="تقديم الصورة"
                      title="تقديم نحو الغلاف"
                      className="ds-control p-1.5 rounded-lg bg-white dark:bg-surface-dark border border-slate-200 dark:border-border-dark text-slate-700 dark:text-slate-200 disabled:opacity-35 hover:border-primary"
                    >
                      <ChevronRight size={14} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === images.length - 1}
                      onClick={() => handleMove(idx, idx + 1)}
                      aria-label="تأخير الصورة"
                      title="تأخير الصورة"
                      className="ds-control p-1.5 rounded-lg bg-white dark:bg-surface-dark border border-slate-200 dark:border-border-dark text-slate-700 dark:text-slate-200 disabled:opacity-35 hover:border-primary"
                    >
                      <ChevronLeft size={14} />
                    </button>
                  </div>

                  {!isCover && (
                    <button
                      type="button"
                      onClick={() => handleMakeCover(idx)}
                      title="تعيين كصورة غلاف"
                      className="ds-control px-2 py-1 rounded-lg bg-primary/10 text-primary hover:bg-primary hover:text-white text-[10px] font-bold flex items-center gap-1 transition-colors"
                    >
                      <Star size={11} />
                      <span>غلاف</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
