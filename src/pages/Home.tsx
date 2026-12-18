import { resolveHomeSections } from '../lib/homeSections';
import UpcomingMatchesCarousel from "../components/UpcomingMatchesCarousel";
import HomeNewsSlider from "../components/HomeNewsSlider";
import ClubWelcome from "../components/ClubWelcome";
import { Link, useNavigate } from "react-router-dom";
import { getNewsPath } from "../lib/seo";
import { updateDoc, serverTimestamp, increment, arrayUnion, arrayRemove, onSnapshot, doc } from "firebase/firestore";
import { useAppStore, HomeSection, MediaItem, isStreamHidden, hasAnyActiveLiveStream, MATCH_TIME_TBD_LABEL, isMatchTimeTbd, getMatchSortTimestamp } from "../store";
import { auth, db, handleFirestoreError, OperationType } from "../lib/firebase";
import toast from "react-hot-toast";
import { motion, AnimatePresence } from "motion/react";
import { useState, useEffect, useMemo, useRef, lazy, Suspense, useCallback } from "react";
import {
  Menu,
  LayoutDashboard,
  Flag,
  Info,
  ShieldCheck,
  Mail,
  Edit2,
  Bell,
  Search,
  Settings,
  CloudSun,
  Cloud,
  CloudMoon,
  Moon,
  MapPin,
  Sunrise,
  Sunset,
  Thermometer,
  Trophy,
  CloudRain,
  Sun,
  Snowflake,
  CloudLightning,
  Activity,
  BarChart2,
  Dribbble,
  Plus,
  Minus,
  Play,
  CheckCircle2,
  Sparkles,
  Users,
  Building2,
  Gamepad2,
  ChevronLeft,
  ChevronRight,
  X,
  Heart,
} from "lucide-react";
import HomeSkeleton from "../components/HomeSkeleton";
import { SafeImage } from "../components/SafeImage";
import { getOptimizedImage } from "../lib/cloudinary";
import { canAccessAdmin } from "../lib/adminAccess";
import {
  extractEmbedSrc,
  extractYouTubeId,
  getFacebookEmbedUrl,
  getTikTokEmbedUrl,
  isFacebookUrl,
  isTikTokUrl,
  isYouTubeUrl,
} from "../lib/videoUtils";

function getHomeVideoEmbedUrl(url?: string, source?: MediaItem["source"]): string | null {
  if (typeof url !== "string" || !url.trim()) return null;
  const cleaned = extractEmbedSrc(url).trim();
  if (!cleaned) return null;

  if (isYouTubeUrl(cleaned)) {
    if (/^https?:\/\/(?:www\.|m\.)?youtube\.com\/embed\//i.test(cleaned)) {
      try {
        const parsed = new URL(cleaned);
        parsed.searchParams.set("autoplay", "1");
        return parsed.href;
      } catch {
        return cleaned;
      }
    }
    const id = extractYouTubeId(cleaned);
    if (id) return `https://www.youtube.com/embed/${id}?autoplay=1&playsinline=1&rel=0`;
  }
  if (isFacebookUrl(cleaned)) return getFacebookEmbedUrl(cleaned, true);
  if (isTikTokUrl(cleaned)) {
    const embedUrl = getTikTokEmbedUrl(cleaned);
    if (embedUrl.startsWith("https://www.tiktok.com/embed/v2/")) return embedUrl;
  }
  if (source === "embed") {
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.href;
    } catch {
      return null;
    }
    return null;
  }
  return null;
}

function isVerticalVideoHint(url?: string): boolean {
  if (!url || typeof url !== "string") return false;
  const lower = url.toLowerCase();
  return (
    lower.includes("/shorts/") ||
    lower.includes("tiktok.com") ||
    lower.includes("/reel/") ||
    lower.includes("/reels/")
  );
}

function formatNewsRelativeDate(value?: string): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  try {
    const diffSec = Math.round((d.getTime() - Date.now()) / 1000);
    const abs = Math.abs(diffSec);
    const rtf = new Intl.RelativeTimeFormat("ar-EG", { numeric: "auto" });
    if (abs < 60) return rtf.format(diffSec, "second");
    if (abs < 3600) return rtf.format(Math.round(diffSec / 60), "minute");
    if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), "hour");
    if (abs < 2592000) return rtf.format(Math.round(diffSec / 86400), "day");
    if (abs < 31536000) return rtf.format(Math.round(diffSec / 2592000), "month");
    return rtf.format(Math.round(diffSec / 31536000), "year");
  } catch {
    return "";
  }
}

function safeWidgetLazy<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      return await factory();
    } catch (error) {
      console.warn('Home widget failed to load offline:', error);
      return { default: (() => null) as unknown as T };
    }
  });
}

// Lazy-loaded secondary widgets to accelerate initial page paint
const AdvertiseWidget = safeWidgetLazy(() => import("../components/AdvertiseWidget"));
const TicketsWidget = safeWidgetLazy(() => import("../components/TicketsWidget"));
const HtmlWidget = safeWidgetLazy(() => import("../components/HtmlWidget"));
const ClubMembersWidget = safeWidgetLazy(() => import("../components/ClubMembersWidget"));
const BusinessWidget = safeWidgetLazy(() => import("../components/BusinessWidget"));
const WorldFansWidget = safeWidgetLazy(() => import("../components/worldFans/WorldFansWidget"));
const PublicServicesWidget = safeWidgetLazy(() => import("../components/widgets/PublicServicesWidget"));
const VideoEmbedWidget = safeWidgetLazy(() => import("../components/widgets/VideoEmbedWidget"));
const GameAdWidget = safeWidgetLazy(() => import("../components/widgets/GameAdWidget"));
const TeamStandingsWidget = safeWidgetLazy(() => import("../components/widgets/TeamStandingsWidget"));
const AnnouncementWidget = safeWidgetLazy(() => import("../components/widgets/AnnouncementWidget"));

function WidgetSkeletonFallback() {
  return (
    <div className="ds-content-card w-full h-32 rounded-xl bg-slate-100/60 dark:bg-surface-dark/40 border border-slate-200/50 dark:border-white/5 animate-pulse" />
  );
}

function LiveMatchTimeDisplay({ match }: { match: any }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!match?.isTimerRunning) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [match?.isTimerRunning, match?.timerStartTime]);

  if (!match) return null;
  const isBasketball = match.sport === 'basketball';
  const defaultBase = isBasketball ? 10 : 0;
  const baseMin = (match.timerBaseMinute !== undefined && match.timerBaseMinute !== null && match.timerBaseMinute !== '')
    ? Number(match.timerBaseMinute)
    : defaultBase;

  if (!match.isTimerRunning || !match.timerStartTime) {
    return <span>{`${String(baseMin).padStart(2, '0')}:00${isBasketball ? '' : "'"}`}</span>;
  }
  const start = new Date(match.timerStartTime).getTime();
  if (isNaN(start)) {
    return <span>{`${String(baseMin).padStart(2, '0')}:00${isBasketball ? '' : "'"}`}</span>;
  }
  const totalSeconds = Math.max(0, Math.floor((now - start) / 1000));
  if (isBasketball) {
    // Basketball countdown timer
    const baseSeconds = baseMin * 60;
    const remainingSeconds = Math.max(0, baseSeconds - totalSeconds);
    const mm = Math.floor(remainingSeconds / 60);
    const ss = remainingSeconds % 60;
    return <span>{`${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`}</span>;
  }
  const baseSeconds = baseMin * 60;
  const currentSeconds = baseSeconds + totalSeconds;
  const mm = Math.floor(currentSeconds / 60);
  const ss = currentSeconds % 60;
  return <span>{`${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}'`}</span>;
}

function UpcomingMatchCountdown({ date }: { date: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    refresh();
    const interval = window.setInterval(refresh, 1000);
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', refresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', refresh);
    };
  }, [date]);
  const target = new Date(date).getTime();
  const remaining = Number.isFinite(target) ? Math.max(0, Math.floor((target - now) / 1000)) : 0;
  const timeLeft = {
    d: Math.floor(remaining / 86400),
    h: Math.floor((remaining % 86400) / 3600),
    m: Math.floor((remaining % 3600) / 60),
    s: remaining % 60,
  };
  return (
                            <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5 text-white dir-ltr scale-[0.80] sm:scale-100" dir="ltr" style={{ transformOrigin: "center" }}>
                              {[
                                { val: timeLeft.d, label: "يوم" },
                                { val: timeLeft.h, label: "ساعة" },
                                { val: timeLeft.m, label: "دقيقة" },
                                { val: timeLeft.s, label: "ثانية", accent: true }
                              ].map((unit, idx, arr) => (
                                <div key={unit.label} className="flex items-center gap-0.5 sm:gap-1">
                                  <div className="flex flex-col items-center gap-0.5">
                                    <div className={`w-5 h-5 sm:w-6 sm:h-6 bg-black/30 rounded flex items-center justify-center border border-white/10 text-[12px] sm:text-xs font-mono font-light tabular-nums backdrop-blur-md ${unit.accent ? 'text-accent' : ''}`}>
                                      {unit.val.toString().padStart(2, "0")}
                                    </div>
                                    <span className="text-[12px] sm:text-[12px] opacity-70 leading-none tracking-widest font-light">{unit.label}</span>
                                  </div>
                                  {idx < arr.length - 1 && <span className="text-white/30 text-[12px] mb-3 font-light">:</span>}
                                </div>
                              ))}
                            </div>
  );
}

export default function Home() {
  const {
    news,
    media,
    mediaPlaylists,
    matches,
    liveStream,
    liveStreams,
    profile,
    homeSections,
    cityInfo,
    ads,
    appSettings,
    newsTags,
    stadiumOpacity,
    setStadiumOpacity,
    dataLoaded,
    sectionFlags,
    aiConfig: storeAiConfig
  } = useAppStore();
  const [clarityOpen, setClarityOpen] = useState(false);
  
  const aiConfig = storeAiConfig || { 
    enabled: true, 
    bannerTitle: 'استوديو المشجع الاتحادي', 
    bannerDescription: 'حول صورتك بالذكاء الاصطناعي وارتدي تيشيرت نادي الاتحاد في معقل زعيم الثغر',
    bannerImage: ''
  };

  const isAdmin = canAccessAdmin(profile);
  const [selectedSport, setSelectedSport] = useState<"football" | "basketball" | "auto">(() => {
    try {
      const saved = typeof window !== 'undefined' ? localStorage.getItem("selected_sport") : null;
      return (saved as "football" | "basketball" | "auto") || "auto";
    } catch (e) {
      return "auto";
    }
  });
  const [autoWeather, setAutoWeather] = useState<{
    temp: string;
    condition: string;
    sunrise: string;
    sunset: string;
    isDay?: boolean;
  } | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (appSettings?.defaultSport && selectedSport === "auto") {
      setSelectedSport(appSettings.defaultSport);
    }
  }, [appSettings?.defaultSport, selectedSport]);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined') localStorage.setItem("selected_sport", selectedSport);
    } catch (e) {}
  }, [selectedSport]);

  useEffect(() => {
    const citySection = homeSections.find(
      (s) => s.type === "city" || s.id === "city",
    );
    if (citySection?.active && (!cityInfo || cityInfo.active !== false)) {
      // Check session cache first (15 mins valid)
      try {
        const cached = sessionStorage.getItem('ittihad_alex_weather');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed && (Date.now() - parsed.ts < 15 * 60 * 1000)) {
            setAutoWeather(parsed.data);
            return;
          }
        }
      } catch (e) {}

      fetch(
        "https://api.open-meteo.com/v1/forecast?latitude=31.2001&longitude=29.9187&current_weather=true&daily=sunrise,sunset&timezone=Africa%2FCairo&forecast_days=1",
      )
        .then(async (r) => {
          if (!r.ok) {
            throw new Error(`Weather API responded with status: ${r.status}`);
          }
          return r.json();
        })
        .then((data) => {
          if (
            !data ||
            !data.current_weather ||
            !data.daily ||
            !data.daily.sunrise ||
            !data.daily.sunset
          )
            return;

          const weatherCodeToText = (code: number) => {
            if (code === 0) return "sun";
            if (code === 1) return "sun";
            if (code === 2) return "partly_cloudy";
            if (code === 3) return "cloudy";
            if (code === 45 || code === 48) return "foggy";
            if (code >= 51 && code <= 55) return "drizzle";
            if (code >= 61 && code <= 65) return "rainy";
            if (code >= 71 && code <= 75) return "snowy";
            if (code >= 80 && code <= 82) return "showers";
            if (code >= 95) return "thunderstorm";
            return "cloudy";
          };

          const formatTime = (timeStr: string) => {
            try {
              if (!timeStr) return "--:--";
              const date = new Date(timeStr);
              if (isNaN(date.getTime())) return "--:--";
              let hours = date.getHours();
              const mins = date.getMinutes().toString().padStart(2, "0");
              const ampm = hours >= 12 ? "PM" : "AM";
              hours = hours % 12;
              hours = hours ? hours : 12;
              return `${hours}:${mins} ${ampm}`;
            } catch (e) {
              return "--:--";
            }
          };

          const weatherPayload = {
            temp: Math.round(data.current_weather.temperature ?? 25).toString(),
            condition: weatherCodeToText(data.current_weather.weathercode ?? 0),
            sunrise: formatTime(data.daily.sunrise[0]),
            sunset: formatTime(data.daily.sunset[0]),
            isDay: data.current_weather.is_day === 1,
          };

          setAutoWeather(weatherPayload);
          try {
            sessionStorage.setItem('ittihad_alex_weather', JSON.stringify({ ts: Date.now(), data: weatherPayload }));
          } catch (e) {}
        })
        .catch((err) => {
          console.warn("Weather fetch suppressed:", err.message);
        });
    }
  }, [homeSections, cityInfo?.active]);

  const handleScoreUpdate = async (matchId: string, team: 'home' | 'away', change: number) => {
    const match = matches.find(m => m.id === matchId);
    if (!match) return;

    const currentScore = team === 'home' ? parseInt(match.homeScore || "0") : parseInt(match.awayScore || "0");
    const newScore = Math.max(0, currentScore + change);

    try {
      await updateDoc(doc(db, 'matches', matchId), {
        [team === 'home' ? 'homeScore' : 'awayScore']: newScore.toString(),
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      console.error('Error updating score:', error);
    }
  };

  const handleStatusUpdate = async (matchId: string, newStatus: 'live' | 'finished' | 'upcoming', toggleTimer?: boolean) => {
    const match = matches.find(m => m.id === matchId);
    if (!match) return;

    try {
      const updates: any = {
        status: newStatus,
        updatedAt: serverTimestamp()
      };

      if (toggleTimer !== undefined) {
        updates.isTimerRunning = !match.isTimerRunning;
        if (updates.isTimerRunning) {
          updates.timerStartTime = new Date().toISOString();
        } else {
          // Store current minute as base before stopping
          const now = new Date();
          const start = match.timerStartTime ? new Date(match.timerStartTime) : now;
          const diffMinutes = Math.floor((now.getTime() - start.getTime()) / 60000);
          if (match.sport === 'basketball') {
            const currentBase = typeof match.timerBaseMinute === 'number' ? match.timerBaseMinute : (Number(match.timerBaseMinute) || 10);
            updates.timerBaseMinute = Math.max(0, currentBase - diffMinutes);
          } else {
            updates.timerBaseMinute = (match.timerBaseMinute || 0) + diffMinutes;
          }
        }
      } else if (newStatus === 'live' && match.status !== 'live') {
        updates.isTimerRunning = true;
        updates.timerStartTime = new Date().toISOString();
        updates.timerBaseMinute = match.sport === 'basketball' ? (match.timerBaseMinute ?? 10) : 0;
      } else if (newStatus === 'finished') {
        updates.isTimerRunning = false;
      }

      await updateDoc(doc(db, 'matches', matchId), updates);
      toast.success(toggleTimer ? (updates.isTimerRunning ? 'تم استئناف الوقت' : 'تم إيقاف الوقت مؤقتاً') : 'تم تحديث حالة المباراة');
    } catch (error) {
      console.error('Error updating status:', error);
      toast.error('فشل تحديث الحالة');
    }
  };

  // Auto-start timer logic: if an upcoming match's time has passed, and we are admin, we can auto-start or prompt.
  // The user asked for "start automatically".
  useEffect(() => {
    if (!isAdmin) return;
    
    const checkUpcoming = () => {
      const now = new Date();
      matches.forEach(m => {
        if (m.status === 'upcoming' && !isMatchTimeTbd(m)) {
          const matchDate = new Date(m.date);
          if (now >= matchDate) {
            // Auto-trigger live status
            handleStatusUpdate(m.id, 'live');
          }
        }
      });
    };

    const interval = setInterval(checkUpcoming, 30000); // Check every 30s
    checkUpcoming(); // Initial check
    return () => clearInterval(interval);
  }, [matches, isAdmin]);

  const [selectedPhotoTab, setSelectedPhotoTab] = useState<string>("all");
  const [selectedVideoTab, setSelectedVideoTab] = useState<string>("all");
  const [selectedHomeVideo, setSelectedHomeVideo] = useState<MediaItem | null>(null);
  const [homeVideoOrientation, setHomeVideoOrientation] = useState<"portrait" | "landscape" | null>(null);
  const videoPlaylistCarouselRef = useRef<HTMLDivElement>(null);
  const scrollVideoPlaylists = (direction: "left" | "right") => {
    if (videoPlaylistCarouselRef.current) {
      videoPlaylistCarouselRef.current.scrollBy({
        left: direction === "left" ? -260 : 260,
        behavior: "smooth",
      });
    }
  };
  const handleOpenHomeVideo = useCallback((videoItem: MediaItem) => {
    setHomeVideoOrientation(null);
    setSelectedHomeVideo(videoItem);
    if (videoItem?.id && typeof videoItem.id === "string" && !videoItem.id.startsWith("media_video_")) {
      updateDoc(doc(db, "media", videoItem.id), {
        views: increment(1),
      }).catch(() => {});
    }
  }, []);
  const handleCloseHomeVideo = useCallback(() => {
    setSelectedHomeVideo(null);
    setHomeVideoOrientation(null);
  }, []);
  const handleLikeHomeVideo = useCallback(async (e: React.MouseEvent, item: MediaItem) => {
    e.stopPropagation();
    if (!auth.currentUser) {
      toast.error("يرجى تسجيل الدخول أولاً للمشاركة والتفاعل");
      return;
    }
    const likesArray = Array.isArray(item.likes) ? item.likes : [];
    const hasLiked = likesArray.includes(auth.currentUser.uid);
    try {
      await updateDoc(doc(db, "media", item.id), {
        likes: hasLiked ? arrayRemove(auth.currentUser.uid) : arrayUnion(auth.currentUser.uid),
      });
      toast.success(hasLiked ? "تم إزالة الإعجاب" : "تم إضافة الإعجاب");
    } catch {
      toast.error("حدث خطأ أثناء التحديث");
    }
  }, []);
  useEffect(() => {
    if (!selectedHomeVideo) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleCloseHomeVideo();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [selectedHomeVideo, handleCloseHomeVideo]);
  const activeHomeVideo = useMemo(() => {
    if (!selectedHomeVideo) return null;
    return media.find((m) => m.id === selectedHomeVideo.id) || selectedHomeVideo;
  }, [selectedHomeVideo, media]);
  const recentNews = news.slice(0, 6);
  const photoMedia = useMemo(() => media.filter((item) => item.type === "photo"), [media]);
  const videoMedia = useMemo(() => media.filter((item) => item.type === "video"), [media]);
  const photoPlaylistTabs = useMemo(
    () =>
      (mediaPlaylists || [])
        .filter(
          (p) => ((p.type as string) === "photo" || (p.type as string) === "all" || !p.type) &&
            photoMedia.some((m) => m.playlistId === p.id)
        )
        .map((p) => {
          const playlistItems = photoMedia.filter((m) => m.playlistId === p.id);
          return {
            id: p.id,
            title: p.title,
            coverUrl: p.coverUrl?.trim() || playlistItems[0]?.thumbnailUrl || playlistItems[0]?.url || "",
            count: playlistItems.length,
          };
        }),
    [mediaPlaylists, photoMedia]
  );
  const videoPlaylistTabs = useMemo(
    () =>
      (mediaPlaylists || [])
        .filter(
          (p) => ((p.type as string) === "video" || (p.type as string) === "all" || !p.type) &&
            videoMedia.some((m) => m.playlistId === p.id)
        )
        .map((p) => {
          const playlistItems = videoMedia.filter((m) => m.playlistId === p.id);
          return {
            id: p.id,
            title: p.title,
            coverUrl: p.coverUrl?.trim() || playlistItems.find((m) => m.thumbnailUrl)?.thumbnailUrl || "",
            count: playlistItems.length,
          };
        }),
    [mediaPlaylists, videoMedia]
  );
  const filteredPhotos = useMemo(
    () => (selectedPhotoTab === "all" ? photoMedia : photoMedia.filter((item) => item.playlistId === selectedPhotoTab)),
    [photoMedia, selectedPhotoTab]
  );
  const filteredVideos = useMemo(
    () => (selectedVideoTab === "all" ? videoMedia : videoMedia.filter((item) => item.playlistId === selectedVideoTab)),
    [videoMedia, selectedVideoTab]
  );
  const recentPhotos = filteredPhotos.slice(0, 5);
  const recentVideos = filteredVideos.slice(0, 9);

  const isBasketballMatch = (match: any) => {
    const sportDetails = [
      match.sport,
      match.competition,
      match.league,
      match.tournament,
      match.category,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return /basket|كرة\s*السلة|السلة|سلة/.test(sportDetails);
  };

  const matchesSport = (match: any, sport: "football" | "basketball") =>
    sport === "basketball" ? isBasketballMatch(match) : !isBasketballMatch(match);

  const allFeatured = useMemo(() => matches
    .filter((m) => m.featured === true)
    .sort((a, b) => getMatchSortTimestamp(a) - getMatchSortTimestamp(b)), [matches]);

  const allLive = useMemo(() => matches.filter((m) => m.status === "live"), [matches]);

  const defaultSport = useMemo(() => {
    const byDate = (a: any, b: any) => getMatchSortTimestamp(a) - getMatchSortTimestamp(b);
    const nearestLive = [...allLive].sort(byDate)[0];
    const nearestUpcoming = matches.filter((m) => m.status === "upcoming").sort(byDate)[0];
    const defaultMatch = nearestLive || allFeatured[0] || nearestUpcoming;
    return defaultMatch && isBasketballMatch(defaultMatch) ? "basketball" : "football";
  }, [allFeatured, allLive, matches]);

  const effectiveSport = useMemo(
    () => selectedSport === "auto" ? defaultSport : selectedSport,
    [selectedSport, defaultSport],
  );

  const sportMatches = useMemo(() => {
    const filtered = matches.filter((match) => matchesSport(match, effectiveSport));
    return filtered.sort((a, b) => {
      const timeA = getMatchSortTimestamp(a);
      const timeB = getMatchSortTimestamp(b);
      if (a.status === "live" && b.status !== "live") return -1;
      if (a.status !== "live" && b.status === "live") return 1;
      if (a.status === "upcoming" && b.status === "finished") return -1;
      if (a.status === "finished" && b.status === "upcoming") return 1;
      if (a.status === "upcoming") return timeA - timeB;
      return timeB - timeA;
    });
  }, [matches, effectiveSport]);

  const heroMatch = useMemo(
    () =>
      sportMatches.find((match) => match.status === "live") ||
      sportMatches.find((match) => match.featured === true) ||
      sportMatches.find((match) => match.status === "upcoming") ||
      sportMatches[0],
    [sportMatches],
  );

  const upcomingMatches = matches
    .filter(
      (match) =>
        match.status === "upcoming" &&
        match.id !== heroMatch?.id &&
        matchesSport(match, effectiveSport),
    )
    .sort((a, b) => getMatchSortTimestamp(a) - getMatchSortTimestamp(b))
    .slice(0, 4);

  const isUpcoming = heroMatch?.status === "upcoming" && !isMatchTimeTbd(heroMatch)
    && new Date(heroMatch.date).getTime() > Date.now();

  const renderMediaWidget = ({
    key,
    title,
    subtitle,
    items,
    totalCount,
    baseViewAllTo,
    mediaTab,
    tabs,
    selectedTab,
    onSelectTab,
    showCoverTabs = false,
    allCoverUrl,
  }: {
    key: string;
    title: string;
    subtitle: string;
    items: typeof media;
    totalCount: number;
    baseViewAllTo: string;
    mediaTab: "photos" | "videos";
    tabs: { id: string; title: string; coverUrl?: string; count?: number }[];
    selectedTab: string;
    onSelectTab: (tabId: string) => void;
    showCoverTabs?: boolean;
    allCoverUrl?: string;
  }) => {
    if (totalCount === 0) return null;
    const viewAllTo =
      selectedTab === "all"
        ? baseViewAllTo
        : `${baseViewAllTo}&playlist=${encodeURIComponent(selectedTab)}`;
    return (
      <motion.section
        key={key}
        variants={itemVariants}
        className="space-y-4"
      >
        <div className="flex items-center justify-between px-1">
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <h2 className="ds-content-heading text-lg font-bold text-slate-800 dark:text-white leading-none">
                {title}
              </h2>
              <span className="bg-primary/15 text-primary-dark dark:text-primary-light text-[12px] font-bold px-2 py-0.5 rounded-full">
                {totalCount}
              </span>
            </div>
            <span className="text-[12px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-widest mt-1">
              {subtitle}
            </span>
          </div>
          <Link
            to={viewAllTo}
            aria-label={`عرض المزيد من ${title}`}
            className="ds-content-card min-h-[44px] px-4 rounded-xl ds-surface flex items-center justify-center text-[12px] font-bold text-primary-dark dark:text-primary-light hover:bg-primary hover:text-white transition-colors"
          >
            عرض المزيد
          </Link>
        </div>

        {tabs.length > 0 && (
          showCoverTabs ? (
            <div className="relative flex items-center">
              <button
                type="button"
                onClick={() => scrollVideoPlaylists("right")}
                aria-label="القوائم السابقة"
                className="ds-control absolute -right-1.5 z-10 w-8 h-8 rounded-full bg-slate-900/80 hover:bg-primary text-white border border-white/15 backdrop-blur-sm flex items-center justify-center shadow-md transition-all active:scale-90 cursor-pointer"
              >
                <ChevronRight size={18} />
              </button>

              <div
                ref={videoPlaylistCarouselRef}
                role="tablist"
                aria-label={title}
                className="flex items-stretch gap-3 overflow-x-auto no-scrollbar pb-1.5 px-5 scroll-smooth snap-x w-full"
              >
              <button
                type="button"
                role="tab"
                aria-selected={selectedTab === "all"}
                onClick={() => onSelectTab("all")}
                className={`group relative w-32 sm:w-36 shrink-0 snap-start rounded-xl overflow-hidden text-right transition-all cursor-pointer border-2 ${
                  selectedTab === "all"
                    ? "border-primary ring-2 ring-primary/25 shadow-md"
                    : "border-border-light dark:border-border-dark opacity-90 hover:opacity-100 hover:border-primary/40"
                }`}
              >
                <div className="relative aspect-[16/10] w-full bg-slate-900 overflow-hidden">
                  {allCoverUrl ? (
                    <SafeImage
                      src={allCoverUrl}
                      alt="الكل"
                      className="w-full h-full object-cover opacity-55 group-hover:scale-105 transition-transform duration-500"
                      width={320}
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-950" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-900/50 to-primary/20" />
                  <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-black/65 text-[10px] font-bold text-white/90">
                    {totalCount}
                  </span>
                  {selectedTab === "all" && (
                    <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-primary text-white text-[10px] font-bold shadow-sm">
                      مختار
                    </span>
                  )}
                  <div className="absolute bottom-2 inset-x-2.5 flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-white line-clamp-1 drop-shadow-sm">
                      الكل
                    </span>
                  </div>
                </div>
              </button>

              {tabs.map((tab) => {
                const isSelected = selectedTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => onSelectTab(tab.id)}
                    className={`group relative w-36 sm:w-44 shrink-0 snap-start rounded-xl overflow-hidden text-right transition-all cursor-pointer border-2 ${
                      isSelected
                        ? "border-primary ring-2 ring-primary/25 shadow-md"
                        : "border-border-light dark:border-border-dark opacity-90 hover:opacity-100 hover:border-primary/40"
                    }`}
                  >
                    <div className="relative aspect-[16/10] w-full bg-slate-900 overflow-hidden">
                      {tab.coverUrl ? (
                        <SafeImage
                          src={tab.coverUrl}
                          alt={tab.title}
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                          width={360}
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-950 flex items-center justify-center">
                          <span className="material-symbols-outlined text-white/40 !text-[28px]">
                            video_library
                          </span>
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/35 to-transparent" />
                      {typeof tab.count === "number" && (
                        <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-black/65 text-[10px] font-bold text-white/90">
                          {tab.count}
                        </span>
                      )}
                      {isSelected && (
                        <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-primary text-white text-[10px] font-bold shadow-sm">
                          مختار
                        </span>
                      )}
                      <div className="absolute bottom-2 inset-x-2.5">
                        <span className="text-xs font-bold text-white line-clamp-1 drop-shadow-sm">
                          {tab.title}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
              </div>

              <button
                type="button"
                onClick={() => scrollVideoPlaylists("left")}
                aria-label="القوائم التالية"
                className="ds-control absolute -left-1.5 z-10 w-8 h-8 rounded-full bg-slate-900/80 hover:bg-primary text-white border border-white/15 backdrop-blur-sm flex items-center justify-center shadow-md transition-all active:scale-90 cursor-pointer"
              >
                <ChevronLeft size={18} />
              </button>
            </div>
          ) : (
            <div
              role="tablist"
              aria-label={title}
              className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 px-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedTab === "all"}
                onClick={() => onSelectTab("all")}
                className={`ds-control px-3.5 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer ${
                  selectedTab === "all"
                    ? "bg-primary text-white shadow-sm"
                    : "bg-white dark:bg-card-dark text-slate-600 dark:text-slate-300 border border-border-light dark:border-border-dark hover:border-primary/40"
                }`}
              >
                الكل
              </button>
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedTab === tab.id}
                  onClick={() => onSelectTab(tab.id)}
                  className={`ds-control px-3.5 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer ${
                    selectedTab === tab.id
                      ? "bg-primary text-white shadow-sm"
                      : "bg-white dark:bg-card-dark text-slate-600 dark:text-slate-300 border border-border-light dark:border-border-dark hover:border-primary/40"
                  }`}
                >
                  {tab.title}
                </button>
              ))}
            </div>
          )
        )}

        <div
          className={
            mediaTab === "videos"
              ? "grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4"
              : "grid grid-cols-2 gap-4"
          }
        >
          {items.map((item, idx) => {
            const isCompactVideo = mediaTab === "videos";
            return (
            <motion.div
              key={item.id}
              whileHover={{ y: -4 }}
              whileTap={{ scale: 0.96 }}
              className={
                isCompactVideo
                  ? `${idx === 0 ? "col-span-2 md:col-span-1" : ""} ${
                      idx === 8
                        ? "hidden md:block lg:hidden"
                        : idx >= 5
                          ? "hidden md:block"
                          : ""
                    }`
                  : idx === 0
                    ? "col-span-2"
                    : ""
              }
            >
            {(() => {
              const cardContent = (
                <>
                  <SafeImage
                    src={item.thumbnailUrl || (item.type === "photo" ? item.url : "") || undefined}
                    alt={item.title || title}
                    className="absolute inset-0 w-full h-full object-cover transition-all duration-700 group-hover:scale-110"
                    width={isCompactVideo ? 520 : 600}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent"></div>

                  <div
                    className={`ds-content-card absolute rounded-lg ds-surface flex items-center justify-center text-white ring-1 ring-white/10 group-hover:bg-primary transition-colors ${
                      isCompactVideo
                        ? "top-3 right-3 h-8 w-8 md:top-2.5 md:right-2.5 md:h-8 md:w-8"
                        : "top-4 right-4 h-9 w-9"
                    }`}
                  >
                    <span
                      className={`material-symbols-outlined font-variation-settings-fill ${
                        isCompactVideo ? "!text-[16px]" : "!text-[18px]"
                      }`}
                    >
                      {item.type === "video" ? "play_arrow" : "photo_library"}
                    </span>
                  </div>

                  <div
                    className={`absolute ${
                      isCompactVideo
                        ? "bottom-4 left-4 right-4 md:bottom-3 md:left-3 md:right-3"
                        : "bottom-5 left-5 right-5"
                    }`}
                  >
                    {item.type === "video" && item.duration && (
                      <span
                        className={`inline-block bg-accent px-1.5 py-0.5 rounded-lg text-white font-bold tracking-tighter shadow-sm ${
                          isCompactVideo ? "mb-1.5 text-[11px]" : "mb-2 text-[12px]"
                        }`}
                      >
                        {item.duration}
                      </span>
                    )}
                    <p
                      className={`font-bold text-white leading-tight line-clamp-2 drop-shadow-sm ${
                        isCompactVideo
                          ? idx === 0
                            ? "text-base md:text-xs"
                            : "text-xs"
                          : idx === 0
                            ? "text-lg"
                            : "text-xs"
                      }`}
                    >
                      {item.title}
                    </p>
                  </div>
                </>
              );

              const cardClassName = `relative flex ${
                isCompactVideo
                  ? idx === 0
                    ? "aspect-[16/9] md:aspect-square"
                    : "aspect-square"
                  : idx === 0
                    ? "aspect-[16/9]"
                    : "aspect-square"
              } overflow-hidden rounded-xl shadow-sm group ds-feature-sheen`;

              if (mediaTab === "videos") {
                return (
                  <button
                    type="button"
                    onClick={() => handleOpenHomeVideo(item)}
                    aria-label={item.title || "تشغيل الفيديو"}
                    className={`w-full text-right cursor-pointer ${cardClassName}`}
                  >
                    {cardContent}
                  </button>
                );
              }

              return (
                <Link
                  to={
                    selectedTab !== "all"
                      ? `/library?tab=photos&playlist=${encodeURIComponent(selectedTab)}&photo=${encodeURIComponent(item.id)}`
                      : `/library?tab=photos&photo=${encodeURIComponent(item.id)}`
                  }
                  className={cardClassName}
                >
                  {cardContent}
                </Link>
              );
            })()}
            </motion.div>
            );
          })}
        </div>
      </motion.section>
    );
  };

  const renderSection = (section: any) => {
    if (!section.active) return null;

    const hour = new Date().getHours();
    const timePhase = hour >= 6 && hour < 18 ? "day" : "night";

    const cardBg = effectiveSport === "basketball" 
      ? "bg-gradient-to-br from-[#ea580c] via-[#c2410c] to-[#7c2d12] border-orange-400/40" 
      : timePhase === "day" 
        ? "bg-gradient-to-br from-[#064e3b] via-[#065f46] to-[#047857] border-[#065f46]/30" 
        : "bg-gradient-to-br from-[#022c1b] via-[#044a2b] to-[#01140c] border-[#045532]/40";

    switch (
      section.type === "custom" && section.id === "city" ? "city" : section.type
    ) {
      case "welcome_intro":
      case "welcome_matches":
      case "welcome_links":
      case "welcome_explore":
      case "welcome_feed":
        return <ClubWelcome part={section.type} />;
      case "hero": {
        const rawName = profile?.name || auth.currentUser?.displayName || (auth.currentUser ? 'عضو الاتحاد' : 'يا سيد البلد');
        const userAvatar = profile?.avatar || auth.currentUser?.photoURL || '';
        const userTier = profile?.tier;

        return (
          <motion.section
            key={section.id}
            variants={itemVariants}
            className="relative space-y-3.5 mb-1"
          >
            {/* Elegant Welcome Greeting Header */}
            <div className="flex items-center justify-between px-2 pt-1 pb-0.5">
              <Link 
                to={auth.currentUser ? "/profile" : "/profile"} 
                className="home-greeting-link flex items-center gap-3 group transition-transform active:scale-98"
              >
                <div className="relative shrink-0">
                  {userAvatar ? (
                    <img 
                      src={userAvatar} 
                      alt={rawName} 
                      width={44}
                      height={44}
                      loading="eager"
                      decoding="async"
                      className="w-11 h-11 rounded-lg object-cover border-2 border-emerald-500/40 group-hover:border-emerald-500 shadow-md shadow-emerald-500/10 transition-all ring-2 ring-emerald-500/20"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className=" ds-feature-panel w-11 h-11 rounded-lg bg-gradient-to-br from-emerald-600 via-primary to-teal-700 border-2 border-white/20 flex items-center justify-center text-white font-bold shadow-md shadow-primary/20 group-hover:scale-105 transition-all">
                      <span className="text-base font-bold">
                        {rawName.charAt(0)}
                      </span>
                    </div>
                  )}
                  <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 bg-emerald-500 rounded-full border-2 border-white dark:border-background-dark flex items-center justify-center shadow-sm">
                    <span className="w-1.5 h-1.5 bg-white rounded-full"></span>
                  </span>
                </div>

                <div className="home-greeting-details flex flex-col text-right">
                  <div className="home-greeting-row">
                    <h2 className="ds-content-heading text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight group-hover:text-primary transition-colors flex items-center gap-1.5">
                      <span className="text-slate-700 dark:text-slate-200 font-bold text-sm">أهلاً،</span>
                      <span className="home-greeting-name text-primary-dark dark:text-emerald-400 font-bold" title={rawName}>{rawName}</span>
                      <span className="text-sm">👋</span>
                    </h2>
                    <span className="home-greeting-badges">
                    {userTier === 'premium' && (
                      <span className="bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[11px] font-bold px-2 py-0.5 rounded-full border border-amber-500/30 flex items-center gap-0.5 shadow-xs">
                        عضو ملكي 👑
                      </span>
                    )}
                    {isAdmin && (
                      <span className="bg-red-500/10 text-red-500 text-[11px] font-bold px-2 py-0.5 rounded-full border border-red-500/20 flex items-center gap-0.5">
                        <ShieldCheck size={10} />
                        إدارة
                      </span>
                    )}
                    </span>
                  </div>
                </div>
              </Link>
            </div>

            {!heroMatch ? (
              <div className="ds-content-card relative bg-slate-50 dark:bg-surface-dark p-12 rounded-xl flex flex-col items-center justify-center text-center gap-3 border border-dashed border-slate-300 dark:border-border-dark shadow-sm">
                {effectiveSport === "football" ? (
                  <Trophy size={48} className="text-slate-300 dark:text-slate-600" />
                ) : (
                  <Dribbble size={48} className="text-slate-300 dark:text-slate-600" />
                )}
                <p className="text-[11px] font-bold text-slate-500">
                  لا توجد مباريات {effectiveSport === "football" ? "كرة قدم" : "كرة سلة"} حالياً
                </p>
              </div>
            ) : (
              <div className="relative">
                {isAdmin && (
                  <button
                    onClick={() =>
                      navigate("/admin", {
                        state: { editCategory: "matches", editId: heroMatch.id },
                      })
                    }
                    className="ds-control absolute -top-2 -right-2 z-40 p-2.5 bg-accent text-white rounded-lg shadow-sm shadow-accent/20 pressable"
                  >
                    <Edit2 size={16} />
                  </button>
                )}

                <div className="relative rounded-xl shadow-sm overflow-hidden">
                  <div className={`relative w-full h-full ds-feature-sheen ${cardBg} border p-5 sm:p-6 rounded-xl`}>
                    {/* Background Effects Container */}
                    <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none select-none rounded-xl">
                      {/* Stadium Image Background */}
                      <div className="absolute inset-0 z-0 rounded-xl overflow-hidden">
                        {heroMatch?.stadiumImage ? (
                          <img 
                            src={getOptimizedImage(heroMatch.stadiumImage, 600) || undefined}
                            width={600}
                            height={360}
                            fetchPriority="high"
                            decoding="async"
                            className="w-full h-full object-cover filter saturate-50 transition-all duration-500 rounded-xl" 
                            style={{ 
                              opacity: heroMatch?.stadiumOpacity ?? stadiumOpacity,
                              filter: `saturate(0.5) blur(${(heroMatch?.stadiumOpacity ?? stadiumOpacity) > 0.5 ? '0px' : '2px'})`
                            }}
                            alt="ملعب المباراة"
                          />
                        ) : (
                          <div className={`w-full h-full rounded-xl ${
                            effectiveSport === "basketball"
                              ? "bg-gradient-to-br from-[#ea580c] via-[#c2410c] to-[#7c2d12]"
                              : "bg-gradient-to-br from-[#023823] via-[#045536] to-[#012215]"
                          }`} />
                        )}

                        {/* Basketball Texture & Court Pattern Overlay */}
                        {effectiveSport === "basketball" && (
                          <>
                            {/* Basketball Court Seam & Texture Overlay */}
                            <svg className="absolute inset-0 w-full h-full opacity-20 pointer-events-none" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none" viewBox="0 0 400 200">
                              <defs>
                                <pattern id="bb-pebbles" width="16" height="16" patternUnits="userSpaceOnUse">
                                  <circle cx="4" cy="4" r="1.2" fill="#000000" opacity="0.35" />
                                  <circle cx="12" cy="12" r="1.2" fill="#000000" opacity="0.35" />
                                  <circle cx="12" cy="4" r="0.8" fill="#ffffff" opacity="0.25" />
                                  <circle cx="4" cy="12" r="0.8" fill="#ffffff" opacity="0.25" />
                                </pattern>
                              </defs>
                              <rect width="100%" height="100%" fill="url(#bb-pebbles)" />
                              {/* Classic curved basketball seams */}
                              <path d="M -50,100 Q 200,-30 450,100" fill="none" stroke="#000000" strokeWidth="4" opacity="0.25" />
                              <path d="M -50,100 Q 200,230 450,100" fill="none" stroke="#000000" strokeWidth="4" opacity="0.25" />
                              <line x1="200" y1="-20" x2="200" y2="220" stroke="#000000" strokeWidth="4" opacity="0.25" />
                              <line x1="-20" y1="100" x2="420" y2="100" stroke="#000000" strokeWidth="4" opacity="0.25" />
                              {/* Basketball Court Key and Free Throw Circle watermark */}
                              <circle cx="200" cy="100" r="55" fill="none" stroke="#ffffff" strokeWidth="2" strokeDasharray="6 6" opacity="0.15" />
                            </svg>
                            {/* Radial Glow highlights for basketball 3D ball curve */}
                            <div className="absolute inset-0 bg-radial from-orange-400/30 via-transparent to-black/60 mix-blend-overlay pointer-events-none" />
                          </>
                        )}

                        <div className={`absolute inset-0 rounded-xl ${
                          effectiveSport === "basketball"
                            ? "bg-gradient-to-t from-[#431407]/90 via-transparent to-[#431407]/40"
                            : "bg-gradient-to-t from-[#011a10] via-[#011a10]/40 to-transparent"
                        }`} />
                      </div>
                    </div>

                    <div className="relative z-10">
                      <div className="mb-6 flex items-center justify-center w-full relative h-8">
                        {/* Right: Competition */}
                        <div className={`ds-content-card absolute right-0 top-1 text-[9px] sm:text-[10px] leading-none max-w-[calc(50%-64px)] sm:max-w-[calc(50%-90px)] shrink-0 font-bold text-white px-1.5 sm:px-2 py-1 h-6 rounded-lg backdrop-blur-md border border-white/10 flex items-center justify-center gap-1 z-20 ${effectiveSport === "basketball" ? "bg-orange-500/30" : "bg-white/10"}`}>
                          {effectiveSport === "basketball" ? <Dribbble size={10} className="text-orange-400 shrink-0" /> : <Trophy size={10} className="text-white shrink-0" />}
                          <span className="truncate" title={heroMatch.competition}>{heroMatch.competition}</span>
                        </div>
                        
                        {/* Center: Live / Timer */}
                        <div className="flex items-center justify-center z-20">
                          {heroMatch.status === "live" ? (
                            <div className="flex shrink-0 items-center justify-center gap-1.5 px-3 py-1.5 h-8 bg-red-600/90 rounded-lg animate-pulse shadow-sm border border-red-500/50">
                              <span className="w-1.5 h-1.5 bg-white rounded-full"></span>
                              <span className="text-white text-[11px] sm:text-[12px] font-bold tracking-widest leading-none">مباشر</span>
                            </div>
                          ) : isUpcoming ? (
                            <UpcomingMatchCountdown date={heroMatch.date} />
                          ) : null}
                        </div>

                        {/* Left: Sport Switcher */}
                        <div className="ds-content-card absolute left-0 top-0 flex shrink-0 bg-white/10 backdrop-blur-md border border-white/10 p-0.5 rounded-lg h-8 z-20">
                          <motion.button
                            whileTap={{ scale: 0.95 }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedSport("football");
                            }}
                            className={`flex items-center justify-center px-1.5 sm:px-2 h-full rounded-md transition-all duration-200 pointer-events-auto ${effectiveSport === "football" ? "bg-white text-slate-900 shadow-sm" : "text-white/60 hover:bg-white/10 hover:text-white"}`}
                            aria-label="كرة قدم"
                          >
                            <Trophy size={12} />
                          </motion.button>
                          <motion.button
                            whileTap={{ scale: 0.95 }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedSport("basketball");
                            }}
                            className={`flex items-center justify-center px-1.5 sm:px-2 h-full rounded-md transition-all duration-200 pointer-events-auto ${effectiveSport === "basketball" ? "bg-[#ea580c] text-white shadow-sm" : "text-white/60 hover:bg-white/10 hover:text-white"}`}
                            aria-label="كرة سلة"
                          >
                            <Dribbble size={12} />
                          </motion.button>
                        </div>
                      </div>

                      <div className="flex justify-center items-center gap-2 sm:gap-6 py-4 sm:py-6 px-1 sm:px-4">
                        <div className="flex flex-col items-center gap-2 sm:gap-4 w-[84px] sm:w-36 group/team shrink-0 z-10">
                          <div className={`ds-content-card relative flex items-center justify-center rounded-[24px] sm:rounded-xl bg-white/10 p-2.5 sm:p-4 ring-1 ring-white/20 backdrop-blur-xl shadow-sm h-20 w-20 sm:h-32 sm:w-32 shrink-0`}>
                            <SafeImage teamName={heroMatch.homeTeam} alt={heroMatch.homeTeam} className="w-full h-full object-contain filter drop-shadow-sm" src={heroMatch.homeLogo || undefined} width={200} />
                          </div>
                          <span className={`text-center font-bold text-white uppercase tracking-wider whitespace-nowrap max-w-full w-full ${((heroMatch.homeTeam || '').trim().includes(' ') || (heroMatch.homeTeam || '').length > 7) ? 'text-[12px] sm:text-[12px]' : 'text-[12px] sm:text-[14px]'}`}>{heroMatch.homeTeam}</span>
                        </div>

                        <div className="flex flex-col items-center justify-center flex-1 px-1 sm:px-4 z-10 min-w-0 max-w-[50%] sm:max-w-none overflow-hidden">
                          <div className={`font-bold text-white filter flex flex-col items-center w-full ${effectiveSport === "basketball" ? "drop-shadow-[0_5px_15px_rgba(234,88,12,0.3)]" : "drop-shadow-[0_5px_15px_rgba(46,204,113,0.3)]"}`}>
                            {heroMatch.status === "upcoming" ? (
                              <div className="flex flex-col items-center w-full justify-center gap-1 sm:gap-2">
                                <div className="text-xl sm:text-3xl opacity-60">VS</div>
                                <div className="w-fit max-w-full mx-auto text-center font-light text-white/90 bg-black/40 px-3 py-1.5 sm:py-2 rounded-xl sm:rounded-lg border border-white/10 leading-tight overflow-hidden">
                                  {!isMatchTimeTbd(heroMatch) ? (
                                    <div className="flex flex-col items-center justify-center gap-0.5 max-w-full text-[11px] sm:text-xs">
                                      <span className="text-slate-200 whitespace-nowrap max-w-full">{new Date(heroMatch.date).toLocaleDateString("ar-EG", { day: "numeric", month: "long", year: "numeric" })}</span>
                                      <div className="flex items-center gap-1.5 whitespace-nowrap max-w-full">
                                        <span className="text-amber-400 font-light">{new Date(heroMatch.date).toLocaleTimeString("ar-EG", { hour: "numeric", minute: "2-digit" })}</span>
                                        <span className="text-white/60">-</span>
                                        <span className="text-white/90">{new Date(heroMatch.date).toLocaleDateString("ar-EG", { weekday: "long" })}</span>
                                      </div>
                                    </div>
                                  ) : (
                                    <span className="text-[11px] sm:text-xs font-bold text-amber-300 whitespace-nowrap">{MATCH_TIME_TBD_LABEL}</span>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <div
                                className={`flex items-center justify-center gap-1 sm:gap-4 tracking-tighter sm:tracking-widest tabular-nums ${String(heroMatch.homeScore).length > 2 || String(heroMatch.awayScore).length > 2 ? "text-2xl sm:text-4xl" : "text-3xl sm:text-5xl"}`}
                              >
                                <div className="flex flex-col items-center gap-1">
                                  {isAdmin && heroMatch.status === 'live' && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleScoreUpdate(heroMatch.id, "home", 1);
                                      }}
                                      className="ds-control p-1 bg-white/20 hover:bg-white/40 rounded-full transition-colors mb-1"
                                    >
                                      <Plus size={16} className="text-white" />
                                    </button>
                                  )}
                                  <span>{heroMatch.homeScore}</span>
                                  {isAdmin && heroMatch.status === 'live' && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleScoreUpdate(
                                          heroMatch.id,
                                          "home",
                                          -1,
                                        );
                                      }}
                                      className="ds-control p-1 bg-white/20 hover:bg-white/40 rounded-full transition-colors mt-1"
                                    >
                                      <Minus size={16} className="text-white" />
                                    </button>
                                  )}
                                </div>
                                <span
                                  className={
                                    effectiveSport === "basketball"
                                      ? "text-orange-400"
                                      : "text-accent"
                                  }
                                >
                                  :
                                </span>
                                <div className="flex flex-col items-center gap-1">
                                  {isAdmin && heroMatch.status === 'live' && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleScoreUpdate(heroMatch.id, "away", 1);
                                      }}
                                      className="ds-control p-1 bg-white/20 hover:bg-white/40 rounded-full transition-colors mb-1"
                                    >
                                      <Plus size={16} className="text-white" />
                                    </button>
                                  )}
                                  <span>{heroMatch.awayScore}</span>
                                  {isAdmin && heroMatch.status === 'live' && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleScoreUpdate(
                                          heroMatch.id,
                                          "away",
                                          -1,
                                        );
                                      }}
                                      className="ds-control p-1 bg-white/20 hover:bg-white/40 rounded-full transition-colors mt-1"
                                    >
                                      <Minus size={16} className="text-white" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                            
                            {heroMatch.status === "finished" && (
                              <div className="flex flex-col items-center gap-1 mt-2">
                                <div className="px-2 sm:px-3 py-1 bg-black/40 border border-white/20 rounded-xl text-white font-bold text-[12px] sm:text-[12px] whitespace-nowrap text-center shadow-inner">
                                  المباراة انتهت
                                </div>
                              </div>
                            )}
                            {heroMatch.status === "live" && (
                              <div className="flex flex-col items-center gap-2 mt-4">
                                <div className="px-5 py-1.5 bg-black/40 border border-white/20 rounded-xl text-white font-digital font-bold text-[18px] tabular-nums text-center tracking-widest shadow-inner">
                                  <LiveMatchTimeDisplay match={heroMatch} />
                                </div>
                                {isAdmin && (
                                  <div className="flex items-center gap-2 mt-1">
                                    <button 
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleStatusUpdate(heroMatch.id, 'live', true);
                                      }}
                                      className={`ds-control px-3 py-1.5 rounded-lg border text-[12px] font-bold flex items-center gap-1 transition-colors ${heroMatch.isTimerRunning ? 'bg-orange-500/20 text-orange-400 border-orange-500/30 hover:bg-orange-500/30' : 'bg-green-500/20 text-green-400 border-green-500/30 hover:bg-green-500/30'}`}
                                    >
                                      {heroMatch.isTimerRunning ? <span className="material-symbols-outlined !text-[12px]">pause</span> : <Play size={10} fill="currentColor" />}
                                      {heroMatch.isTimerRunning ? 'إيقاف مؤقت' : 'تشغيل الوقت'}
                                    </button>
                                    <button 
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if(window.confirm('هل أنت متأكد من إنهاء المباراة؟')) {
                                          handleStatusUpdate(heroMatch.id, 'finished');
                                        }
                                      }}
                                      className="ds-control px-3 py-1.5 rounded-lg border bg-red-500/20 text-red-400 border-red-500/30 hover:bg-red-500/30 text-[12px] font-bold flex items-center gap-1 transition-colors"
                                    >
                                      <span className="material-symbols-outlined !text-[12px]">stop</span>
                                      إنهاء المباراة
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-col items-center gap-2 sm:gap-4 w-[84px] sm:w-36 group/team shrink-0 z-10">
                          <div
                            className={`ds-content-card relative flex items-center justify-center rounded-[24px] sm:rounded-xl bg-white/10 p-2.5 sm:p-4 ring-1 ring-white/20 backdrop-blur-xl shadow-sm h-20 w-20 sm:h-32 sm:w-32 shrink-0`}
                          >
                            <SafeImage
                              teamName={heroMatch.awayTeam}
                              alt={heroMatch.awayTeam}
                              className="w-full h-full object-contain filter drop-shadow-sm"
                              src={heroMatch.awayLogo || undefined}
                              width={200}
                            />
                          </div>
                          <span className={`text-center font-bold text-white uppercase tracking-wider whitespace-nowrap max-w-full w-full ${((heroMatch.awayTeam || '').trim().includes(' ') || (heroMatch.awayTeam || '').length > 7) ? 'text-[12px] sm:text-[12px]' : 'text-[12px] sm:text-[14px]'}`}>
                            {heroMatch.awayTeam}
                          </span>
                        </div>
                      </div>

                      {/* Restored Action Buttons for Everyone */}
                      <div className="mt-8 grid grid-cols-2 gap-4 relative z-20">
                        <Link
                          to={
                            heroMatch.status === "live" || hasAnyActiveLiveStream(liveStreams)
                              ? "/live"
                              : "/matches"
                          }
                          className="ds-content-card h-14 rounded-lg bg-white text-primary-dark hover:bg-primary-light hover:text-white transition-all duration-300 font-bold text-[12px] flex items-center justify-center gap-3 shadow-sm group/btn relative z-30 cursor-pointer stream-cta-attention"
                        >
                          <span className="material-symbols-outlined !text-[20px] group-hover/btn:translate-x-1 transition-transform">
                            {heroMatch.status === "live" || hasAnyActiveLiveStream(liveStreams)
                              ? "sensors"
                              : "event"}
                          </span>
                          {heroMatch.status === "live" || hasAnyActiveLiveStream(liveStreams)
                            ? "دخول البث"
                            : "التفاصيل"}
                        </Link>

                        {heroMatch.status === "upcoming" ? (
                          <Link
                            to="/fan-zone"
                            state={{ activeTab: "predictions" }}
                            className={`h-14 rounded-lg text-white transition-all duration-300 font-bold text-[12px] flex items-center justify-center gap-3 shadow-sm animate-pulse relative z-30 cursor-pointer ${effectiveSport === "basketball" ? "bg-orange-600 hover:bg-orange-700" : "bg-accent hover:bg-accent-dark"}`}
                          >
                            <span className="material-symbols-outlined !text-[20px]">
                              stadium
                            </span>
                            توقع النتيجة
                          </Link>
                        ) : (
                          <Link
                            to="/library?tab=videos"
                            className="h-14 rounded-lg bg-[#EAB308] text-white hover:bg-[#CA8A04] transition-all duration-300 font-bold text-[12px] flex items-center justify-center gap-3 shadow-sm relative z-30 cursor-pointer"
                          >
                            <span className="material-symbols-outlined !text-[20px]">
                              movie
                            </span>
                            ملخص المباراة
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </motion.section>
        );
      }

      case "live":
        if (hasAnyActiveLiveStream(liveStreams)) {
          return (
            <motion.section
              key={section.id}
              variants={itemVariants}
              className="relative z-20"
            >
              <Link
                to="/live"
                className="flex items-center justify-between p-4 rounded-xl bg-accent/10 border border-accent/20 ds-feature-sheen pressable relative z-30 cursor-pointer"
              >
                <div className="flex items-center gap-4">
                  <div className="h-12 w-12 rounded-lg bg-accent flex items-center justify-center text-white shadow-sm animate-pulse">
                    <span className="material-symbols-outlined font-variation-settings-fill">
                      broadcast_on_home
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-sm font-bold text-slate-800 dark:text-white">
                      بث مباشر متاح الآن
                    </span>
                    <div className="flex flex-wrap gap-2 mt-1">
                      {!isStreamHidden(liveStreams.football) && liveStreams.football?.isActive && (
                        <span className="text-[12px] font-bold bg-primary text-white px-1.5 py-0.5 rounded uppercase flex items-center gap-1">
                          <span className="material-symbols-outlined !text-[12px]">sports_soccer</span>
                          كرة القدم
                        </span>
                      )}
                      {!isStreamHidden(liveStreams.basketball) && liveStreams.basketball?.isActive && (
                        <span className="text-[12px] font-bold bg-orange-600 text-white px-1.5 py-0.5 rounded uppercase flex items-center gap-1">
                          <span className="material-symbols-outlined !text-[12px]">sports_basketball</span>
                          كرة السلة
                        </span>
                      )}
                      {!isStreamHidden(liveStreams.programs) && liveStreams.programs?.isActive && (
                        <span className="text-[12px] font-bold bg-indigo-600 text-white px-1.5 py-0.5 rounded uppercase flex items-center gap-1">
                          <span className="material-symbols-outlined !text-[12px]">live_tv</span>
                          برامج
                        </span>
                      )}
                      {!isStreamHidden(liveStreams.custom) && liveStreams.custom?.isActive && (
                        <span className="text-[12px] font-bold bg-emerald-600 text-white px-1.5 py-0.5 rounded uppercase flex items-center gap-1">
                          <span className="material-symbols-outlined !text-[12px]">sensors</span>
                          {liveStreams.custom?.customName?.trim() || 'بث خاص'}
                        </span>
                      )}
                      {(liveStreams.customTabs || [])
                        .filter((tab) => !isStreamHidden(tab) && tab.isActive)
                        .map((tab) => (
                          <span key={tab.id} className="text-[12px] font-bold bg-emerald-600 text-white px-1.5 py-0.5 rounded uppercase flex items-center gap-1">
                            <span className="material-symbols-outlined !text-[12px]">sensors</span>
                            {tab.customName?.trim() || 'بث مخصص'}
                          </span>
                        ))}
                    </div>
                  </div>
                </div>
                <div className="ds-content-card h-10 w-10 rounded-xl bg-white dark:bg-surface-dark flex items-center justify-center text-slate-400">
                  <span className="material-symbols-outlined rotate-180">
                    arrow_back
                  </span>
                </div>
              </Link>
            </motion.section>
          );
        }
        return null;

      case "custom":
        return (
          <motion.section key={section.id} variants={itemVariants} className="home-fan-ticket" aria-label={section.title || "فان زون"}>
            <div className="home-fan-ticket-main">
              <div className="home-fan-ticket-top"><span>تذكرتك إلى المدرج</span><span lang="en">FAN ZONE / 01</span></div>
              <div className="home-fan-ticket-body">
                <div className="home-fan-ticket-copy">
                  <span className="home-fan-label">{section.title || "مجتمع المشجعين"}</span>
                  <h2>هنا صوتك..<br /><em>وهنا مدرجك.</em></h2>
                  <p>حكاياتنا، توقعاتنا، وشغفنا بالاتحاد.<br />خد مكانك وسط الاتحاداوية وشاركنا الحكاية.</p>
                  <Link to="/fan-zone" className="home-fan-enter">ادخل فان زون <span aria-hidden="true">↖</span></Link>
                </div>
                <div className="home-fan-terrace" aria-hidden="true"><div><Users size={38} strokeWidth={1.5} /><strong>زعيم الثغر</strong><span>إيد واحدة • صوت واحد</span></div></div>
              </div>
              <div className="home-fan-activities">
                <Link to="/fan-zone"><span className="material-symbols-outlined" aria-hidden="true">forum</span>شارك في النقاش</Link>
                <Link to="/fan-zone"><Trophy size={17} aria-hidden="true" />توقّع النتيجة</Link>
                <Link to="/fan-zone"><Flag size={17} aria-hidden="true" />شجّع الزعيم</Link>
              </div>
            </div>
            <div className="home-fan-ticket-stub" aria-hidden="true"><span>الاتحاد يجمعنا</span><div className="home-fan-barcode" /><small lang="en">ALEX • FAN PASS</small></div>
          </motion.section>
        );

      case "news":
        return (
          <motion.section
            key={section.id}
            variants={itemVariants}
            className="space-y-4"
          >
            <div className="home-news-heading flex items-center justify-between gap-4 px-1">
              <div className="flex flex-col">
                <h2 className="ds-content-heading text-lg font-bold text-slate-800 dark:text-white leading-none">
                  {section.title || "آخر الأخبار"}
                </h2>
                <span className="text-[12px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-widest mt-1">
                  Latest Club Updates
                </span>
              </div>
              <Link
                to="/news"
                className="ds-content-card min-h-[44px] px-4 rounded-xl ds-surface flex items-center justify-center text-[12px] font-bold text-primary-dark dark:text-primary-light hover:bg-primary hover:text-white transition-colors"
              >
                عرض الكل
              </Link>
            </div>

            <HomeNewsSlider />

            <div className="ds-home-news-list flex gap-4 overflow-x-auto no-scrollbar scroll-smooth snap-x pb-1 -mx-4 px-4">
              {recentNews.map((item, index) => (
                <div
                  key={item.id}
                  className="flex-shrink-0 w-[280px] snap-center group"
                >
                  <Link
                    to={getNewsPath(item)}
                    className="ds-content-card block relative overflow-hidden rounded-xl bg-white dark:bg-surface-dark border border-border-light dark:border-border-dark shadow-sm"
                  >
                    <div className="aspect-[16/10] overflow-hidden relative">
                      <SafeImage
                        src={item.image || undefined}
                        alt={item.title}
                        className="w-full h-full object-cover group-hover:scale-110 transition-all duration-700"
                        width={800}
                        fetchPriority={index === 0 ? "high" : "auto"}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent"></div>
                      <div className="absolute top-4 left-4 z-20 flex gap-1.5 flex-wrap max-w-[90%]">
                        {item.newsType === 'article' && (
                          <div className="h-7 px-2.5 bg-amber-500/95 backdrop-blur-md rounded-lg flex items-center justify-center gap-1 text-[12px] font-bold text-white uppercase tracking-widest ring-1 ring-white/20 shadow-sm">
                            <span className="material-symbols-outlined !text-[14px]">edit_note</span>
                            <span>مقال</span>
                          </div>
                        )}
                        {item.videoUrl && (
                          <div className="h-7 px-2.5 bg-red-600/90 backdrop-blur-md rounded-lg flex items-center justify-center gap-1 text-[12px] font-bold text-white uppercase tracking-widest ring-1 ring-white/20 shadow-sm">
                            <span className="material-symbols-outlined !text-[14px]">play_arrow</span>
                            <span>فيديو</span>
                          </div>
                        )}
                        <div className="h-7 px-3 bg-primary/90 backdrop-blur-md rounded-lg flex items-center justify-center text-[12px] font-bold text-white uppercase tracking-widest ring-1 ring-white/20 shadow-sm">
                          {item.category || (item.type === "rss" ? "أخبار خارجية" : "رسمي")}
                        </div>
                        {item.tagIds?.map((tagId: string) => {
                          const tagObj = newsTags?.find((t: any) => t.id === tagId);
                          if (!tagObj) return null;
                          return (
                            <div 
                              key={tagObj.id} 
                              className="h-7 px-3 backdrop-blur-md rounded-lg flex items-center justify-center text-[12px] font-bold text-white uppercase tracking-widest ring-1 ring-white/20 shadow-sm"
                              style={{ backgroundColor: `${tagObj.color}cc` }}
                            >
                              {tagObj.name}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <div className="p-5">
                      <h3 className="ds-content-heading text-sm font-bold text-slate-800 dark:text-white line-clamp-2 leading-relaxed min-h-[40px] group-hover:text-primary transition-colors">
                        {item.title}
                      </h3>
                      <div className="mt-4 flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          <span className="material-symbols-outlined !text-[12px]">
                            schedule
                          </span>
                          {formatNewsRelativeDate(item.date)}
                        </div>
                        <div className="text-[12px] font-bold text-primary-dark dark:text-primary-light">
                          اقرأ المزيد
                        </div>
                      </div>
                    </div>
                  </Link>
                </div>
              ))}
            </div>
          </motion.section>
        );

      case "media_photos":
        return renderMediaWidget({
          key: section.id,
          title: section.title && section.title !== "ميديا الاتحاد" && section.title !== "ميديا الاتحاد والملخصات" ? section.title : "صور الاتحاد",
          subtitle: "Exclusive Photos",
          items: recentPhotos,
          totalCount: photoMedia.length,
          baseViewAllTo: "/library?tab=photos",
          mediaTab: "photos",
          tabs: photoPlaylistTabs,
          selectedTab: selectedPhotoTab,
          onSelectTab: setSelectedPhotoTab,
        });

      case "media_videos":
        return renderMediaWidget({
          key: section.id,
          title: section.title && section.title !== "ميديا الاتحاد" && section.title !== "ميديا الاتحاد والملخصات" ? section.title : "فيديوهات الاتحاد",
          subtitle: "Exclusive Videos",
          items: recentVideos,
          totalCount: videoMedia.length,
          baseViewAllTo: "/library?tab=videos",
          mediaTab: "videos",
          tabs: videoPlaylistTabs,
          selectedTab: selectedVideoTab,
          onSelectTab: setSelectedVideoTab,
          showCoverTabs: true,
          allCoverUrl: videoMedia.find((m) => m.isFeatured)?.thumbnailUrl || videoMedia[0]?.thumbnailUrl,
        });

      case "media": {
        const hasSplitPhotos = activeSections.some((s) => s.type === "media_photos");
        const hasSplitVideos = activeSections.some((s) => s.type === "media_videos");
        const photosEl = !hasSplitPhotos
          ? renderMediaWidget({
              key: `${section.id}-photos`,
              title: "صور الاتحاد",
              subtitle: "Exclusive Photos",
              items: recentPhotos,
              totalCount: photoMedia.length,
              baseViewAllTo: "/library?tab=photos",
              mediaTab: "photos",
              tabs: photoPlaylistTabs,
              selectedTab: selectedPhotoTab,
              onSelectTab: setSelectedPhotoTab,
            })
          : null;
        const videosEl = !hasSplitVideos
          ? renderMediaWidget({
              key: `${section.id}-videos`,
              title: "فيديوهات الاتحاد",
              subtitle: "Exclusive Videos",
              items: recentVideos,
              totalCount: videoMedia.length,
              baseViewAllTo: "/library?tab=videos",
              mediaTab: "videos",
              tabs: videoPlaylistTabs,
              selectedTab: selectedVideoTab,
              onSelectTab: setSelectedVideoTab,
              showCoverTabs: true,
              allCoverUrl: videoMedia.find((m) => m.isFeatured)?.thumbnailUrl || videoMedia[0]?.thumbnailUrl,
            })
          : null;
        if (!photosEl && !videosEl) return null;
        return (
          <div className="flex flex-col" style={{ gap: `${section.spacing ?? 24}px` }}>
            {photosEl}
            {videosEl}
          </div>
        );
      }

      case "matches":
        if (upcomingMatches.length === 0) return null;
        return <motion.section key={section.id} variants={itemVariants} className="home-fixtures-carousel-section"><UpcomingMatchesCarousel matches={upcomingMatches} title={section.title}/></motion.section>;

      case "announcement":
        return (
          <motion.section key={section.id} variants={itemVariants}>
            <Suspense fallback={<WidgetSkeletonFallback />}>
              <AnnouncementWidget
                sectionId={section.id}
                title={section.title}
                subtitle={section.subtitle}
                buttonText={section.buttonText}
                link={section.link}
                dismissible={section.dismissible !== false}
              />
            </Suspense>
          </motion.section>
        );

      case "team_standings":
        return (
          <motion.section key={section.id} variants={itemVariants}>
            <Suspense fallback={<WidgetSkeletonFallback />}>
              <TeamStandingsWidget title={section.title} link={section.link} />
            </Suspense>
          </motion.section>
        );

      case "history":
        return (
          <motion.section key={section.id} variants={itemVariants} className="home-heritage" aria-label={section.title || "تاريخ العراقة"}>
            <div className="home-heritage-masthead"><span><ShieldCheck size={18} aria-hidden="true" /> أرشيف زعيم الثغر</span><span>من قلب الإسكندرية</span></div>
            <div className="home-heritage-story">
              <div className="home-heritage-copy">
                <span className="home-heritage-eyebrow">حكاية نادي.. وذاكرة مدينة</span>
                <h2>{section.title || "تاريخ العراقة"}</h2>
                <p>أكثر من ١٠٠ عام من المجد والبطولات.<br />صفحات كتبها الرواد، وحكايات عاشت في قلوب الجماهير.</p>
                <Link to="/history" className="home-heritage-link">افتح صفحات التاريخ <span aria-hidden="true">←</span></Link>
              </div>
              <div className="home-heritage-seal" aria-hidden="true"><span>جذور راسخة</span><strong>١٩٠٦</strong><small>وشغف يتجدّد</small></div>
            </div>
            <div className="home-heritage-records">
              <div><Trophy size={22} aria-hidden="true" /><strong>٦</strong><span>كأس مصر</span></div>
              <div><Dribbble size={22} aria-hidden="true" /><strong>٧٥</strong><span>بطولة سلة</span></div>
              <div><Flag size={22} aria-hidden="true" /><strong>١٩٠٦</strong><span>سنة التأسيس</span></div>
            </div>
            <div className="home-heritage-footnote"><span>الاتحاد السكندري</span><span lang="en">THE HERITAGE COLLECTION</span></div>
          </motion.section>
        );

      case "ads": {
        const activeAds = ads.filter((a) => a.active);
        if (activeAds.length === 0) return null;

        return (
          <motion.section
            key={section.id}
            variants={itemVariants}
            className="relative z-20"
          >
            <div className="flex gap-4 overflow-x-auto no-scrollbar snap-x snap-mandatory -mx-4 px-4 pb-2">
              {activeAds.map((ad) => (
                <div
                  key={ad.id}
                  className="flex-shrink-0 w-full group snap-center"
                >
                  {ad.link ? (
                    <a
                      href={ad.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block relative aspect-[21/9] rounded-xl overflow-hidden shadow-sm group-hover:shadow-sm transition-all duration-500"
                    >
                      <img
                        src={getOptimizedImage(ad.image, 800) || undefined}
                        alt={ad.title}
                        width={800}
                        height={343}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                      <div className="absolute bottom-5 left-5 right-5 text-right">
                        <h4 className="text-white text-lg font-bold leading-tight drop-shadow-lg">
                          {ad.title}
                        </h4>
                      </div>
                    </a>
                  ) : (
                    <div className="relative aspect-[21/9] rounded-xl overflow-hidden shadow-sm">
                      <img
                        src={getOptimizedImage(ad.image, 800) || undefined}
                        alt={ad.title}
                        width={800}
                        height={343}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                      <div className="absolute bottom-5 left-5 right-5 text-right">
                        <h4 className="text-white text-lg font-bold leading-tight drop-shadow-lg">
                          {ad.title}
                        </h4>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
            {activeAds.length > 1 && (
              <div className="flex justify-center gap-1.5 mt-2">
                {activeAds.map((_, i) => (
                  <div
                    key={i}
                    className="h-1 w-4 rounded-full bg-slate-200 dark:bg-slate-700"
                  />
                ))}
              </div>
            )}
          </motion.section>
        );
      }

      case "poll":
      // Wait, the store uses 'polls' in the switch but let's check
      case "polls":
        return (
          <motion.section key={section.id} variants={itemVariants}>
            <div className="ds-content-card ds-surface rounded-xl p-8 border border-primary/10 shadow-sm relative overflow-hidden group">
              <div className="absolute -top-10 -right-10 w-40 h-40 bg-primary/5 rounded-full blur-3xl group-hover:bg-primary/10 transition-all"></div>
              <div className="relative flex flex-col items-center text-center gap-4">
                <div className="h-14 w-14 rounded-[24px] bg-primary/10 text-primary flex items-center justify-center">
                  <span className="material-symbols-outlined !text-3xl">
                    how_to_vote
                  </span>
                </div>
                <div className="flex flex-col items-center">
                  <h3 className="ds-content-heading text-xl font-bold text-slate-800 dark:text-white leading-none">
                    توقعات الجماهير
                  </h3>
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-2">
                    Voice your opinion
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-bold max-w-[240px]">
                  شاركنا رأيك وتوقعاتك في استفتاءات نادي الاتحاد الأسبوعية.
                </p>
                <Link
                  to="/fan-zone"
                  className="w-full h-12 bg-slate-900 dark:bg-primary text-white rounded-lg text-[11px] font-bold shadow-sm flex items-center justify-center hover:scale-105 active:scale-95 transition-all"
                >
                  عرض الاستطلاعات
                </Link>
              </div>
            </div>
          </motion.section>
        );

      case "widget":
        if (!section.htmlCode) return null;
        return (
          <motion.section
            key={section.id}
            variants={itemVariants}
            className="overflow-hidden rounded-lg shadow-sm"
          >
            <Suspense fallback={<WidgetSkeletonFallback />}>
              <HtmlWidget htmlCode={section.htmlCode} id={section.id} />
            </Suspense>
          </motion.section>
        );

      case "video":
      case "video_embed":
      case "youtube":
      case "facebook":
        if (!section.videoUrl) return null;
        return (
          <motion.section
            key={section.id}
            variants={itemVariants}
          >
            <Suspense fallback={<WidgetSkeletonFallback />}>
              <VideoEmbedWidget 
                id={section.id}
                title={section.title}
                subtitle={section.subtitle}
                videoUrl={section.videoUrl}
                videoType={section.videoType}
                aspectRatio={section.aspectRatio}
                autoplay={section.autoplay}
              />
            </Suspense>
          </motion.section>
        );

      case "image": {
        if (!section.imageUrl) return null;

        // Sizing logic:
        // bannerHeight: 0 or bannerSize === 'max' means maximum full natural size without any crop
        const isMaxHeight = section.bannerHeight === 0 || section.bannerSize === 'max';
        const heightStyle = isMaxHeight 
          ? { maxHeight: 'none' } 
          : section.bannerHeight 
            ? { maxHeight: `${section.bannerHeight}px` } 
            : { maxHeight: '400px' };

        const fitClass = section.imageFit === 'contain' 
          ? 'object-contain w-full bg-slate-950/5 dark:bg-black/40' 
          : section.imageFit === 'auto'
            ? 'object-scale-down w-full'
            : 'object-cover w-full';

        const widthWrapperClass = section.bannerWidth === 'compact'
          ? 'max-w-md mx-auto w-full'
          : section.bannerWidth === 'medium'
            ? 'max-w-3xl mx-auto w-full'
            : 'w-full';

        const ImageContent = (
          <motion.section
            key={section.id}
            variants={itemVariants}
            style={{ marginBottom: typeof section.spacing === 'number' ? `${section.spacing}px` : undefined }}
            className={`ds-content-card relative overflow-hidden rounded-lg md:rounded-xl shadow-md border border-border-light dark:border-border-dark bg-white dark:bg-card-dark transition-all duration-300 ${widthWrapperClass}`}
          >
            <div className="relative w-full overflow-hidden flex items-center justify-center" style={heightStyle}>
              <img
                src={getOptimizedImage(section.imageUrl, 800) || section.imageUrl}
                alt={section.title || "Banner"}
                width={1200}
                height={section.bannerHeight || 400}
                style={heightStyle}
                className={`h-auto transition-transform duration-500 hover:scale-[1.01] ${fitClass}`}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
              />
            </div>
            {section.title && (
              <div className="absolute bottom-0 left-0 right-0 p-3 sm:p-4 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none">
                <h3 className="ds-content-heading text-white text-xs sm:text-sm font-bold drop-shadow-md">
                  {section.title}
                </h3>
                {section.subtitle && (
                  <p className="text-white/80 text-[12px] sm:text-xs font-medium mt-0.5 drop-shadow-sm">
                    {section.subtitle}
                  </p>
                )}
              </div>
            )}
          </motion.section>
        );

        if (section.link) {
          return (
            <a
              key={section.id}
              href={section.link}
              target="_blank"
              rel="noopener noreferrer"
              className="block active:scale-[0.99] transition-transform"
            >
              {ImageContent}
            </a>
          );
        }
        return ImageContent;
      }

      case "advertise":
        return (
          <motion.section key={section.id} variants={itemVariants}>
            <Suspense fallback={<WidgetSkeletonFallback />}>
              <AdvertiseWidget />
            </Suspense>
          </motion.section>
        );

      case "club_members":
      case "club_members_ad":
      case "club_members_banner":
        return (
          <motion.section key={section.id} variants={itemVariants}>
            <Suspense fallback={<WidgetSkeletonFallback />}>
              <ClubMembersWidget title={section.title} />
            </Suspense>
          </motion.section>
        );

      case "world_fans":
      case "world_association":
        if (sectionFlags.worldFans === false) return null;
        return (
          <motion.section key={section.id} variants={itemVariants}>
            <Suspense fallback={<WidgetSkeletonFallback />}>
              <WorldFansWidget title={section.title} />
            </Suspense>
          </motion.section>
        );

      case "public_services":
      case "services":
        if (sectionFlags.fanServices === false) return null;
        return (
          <motion.section key={section.id} variants={itemVariants}>
            <Suspense fallback={<WidgetSkeletonFallback />}>
              <PublicServicesWidget />
            </Suspense>
          </motion.section>
        );

      case "business":
      case "business_directory":
      case "ittihad_business":
        if (sectionFlags.itthadawyBusiness === false) return null;
        return (
          <motion.section key={section.id} variants={itemVariants}>
            <Suspense fallback={<WidgetSkeletonFallback />}>
              <BusinessWidget title={section.title} />
            </Suspense>
          </motion.section>
        );

      case "store":
      case "fan_store":
      case "shop":
        if (sectionFlags.fanStore === false) return null;
        return null;

      case "tickets":
        return (
          <motion.section key={section.id} variants={itemVariants}>
            <Suspense fallback={<WidgetSkeletonFallback />}>
              <TicketsWidget title={section.title} link={section.link} />
            </Suspense>
          </motion.section>
        );

      case "game":
        if (sectionFlags?.game === false) return null;
        return (
          <motion.section
            key={section.id}
            variants={itemVariants}
          >
            <Suspense fallback={<WidgetSkeletonFallback />}>
              <GameAdWidget title={section.title} />
            </Suspense>
          </motion.section>
        );

      case "ai_banner":
        if (!aiConfig.enabled) return null;
        return (
          <motion.section
            key={section.id}
            variants={itemVariants}
          >
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true }}
              className="relative overflow-hidden rounded-xl bg-gradient-to-br from-[#064e3b] to-primary p-4 shadow-sm shadow-primary/10 group cursor-pointer"
              onClick={() => navigate('/jersey-tryon')}
            >
              {/* Background Image with custom opacity */}
              {aiConfig.bannerImage && (
                <div 
                  className="absolute inset-0 bg-cover bg-center transition-opacity duration-300"
                  style={{ 
                    backgroundImage: `url(${aiConfig.bannerImage})`,
                    opacity: (aiConfig.bannerOpacity !== undefined ? aiConfig.bannerOpacity : 70) / 100
                  }}
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/50 to-transparent pointer-events-none"></div>
              <div className="ds-content-card absolute top-0 right-0 w-32 h-32 bg-white/10 blur-3xl -translate-y-1/2 translate-x-1/2 rounded-full pointer-events-none"></div>
              
              {/* Fan / Stadium Background Watermark Icon on the Left */}
              <Users size={80} className="absolute -left-3 -bottom-4 text-white/10 pointer-events-none group-hover:scale-110 group-hover:text-amber-300/20 transition-all duration-500" />

              <div className="relative z-10 flex items-center justify-between gap-4">
                <div className="text-right flex-1">
                  <h3 className="ds-content-heading text-sm sm:text-base font-bold text-white italic drop-shadow">
                    {aiConfig.bannerTitle || "صورتك بتيشيرت الاتحاد"}
                  </h3>
                  <div className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-bold text-white/90">
                    <span className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse"></span>
                    جرب الآن مجاناً
                  </div>
                </div>

                {/* Fan & Stadium Badge Icon on the Left */}
                <div className="flex items-center gap-2 shrink-0">
                  <div className="h-11 w-11 rounded-lg bg-gradient-to-br from-amber-400/20 to-emerald-500/30 backdrop-blur-md border border-amber-400/40 flex items-center justify-center text-amber-300 shadow-sm group-hover:scale-110 group-hover:rotate-6 transition-all duration-500 relative">
                    <Users size={22} className="text-amber-300" />
                    <span className="absolute -top-1 -right-1 w-4 h-4 bg-emerald-500 rounded-full border-2 border-slate-900 flex items-center justify-center">
                      <Sparkles size={9} className="text-white" />
                    </span>
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.section>
        );

      case "city": {
        const isCityActive = cityInfo ? cityInfo.active : true;
        if (!isCityActive) return null;

        const useAuto = cityInfo?.useAutoWeather ?? true;
        
        // Cairo time for manual day/night determination
        const cairoHourStr = new Intl.DateTimeFormat("en-US", {
          timeZone: "Africa/Cairo",
          hour: "numeric",
          hour12: false,
        }).format(new Date());
        const cairoHour = parseInt(cairoHourStr === "24" ? "0" : cairoHourStr);

        const isDay = useAuto ? (autoWeather?.isDay ?? (cairoHour >= 6 && cairoHour < 19)) : (cairoHour >= 6 && cairoHour < 19);
        
        // Simplified mapping for conditions
        const rawCondition = (useAuto ? autoWeather?.condition || "sun" : (cityInfo?.condition || "صافي")).toLowerCase();
        let cond = "sun";
        
        if (rawCondition.includes("rain") || rawCondition.includes("مطر") || rawCondition.includes("زخات")) cond = "rainy";
        else if (rawCondition.includes("storm") || rawCondition.includes("رعد")) cond = "thunderstorm";
        else if (rawCondition.includes("snow") || rawCondition.includes("ثلج")) cond = "snowy";
        else if (rawCondition.includes("cloud") || rawCondition.includes("غائم") || rawCondition.includes("سحب")) cond = "cloudy";
        else if (rawCondition.includes("fog") || rawCondition.includes("ضباب")) cond = "foggy";
        else if (rawCondition.includes("clear") || rawCondition.includes("sunny") || rawCondition.includes("صافي") || rawCondition.includes("شمس")) cond = "sun";

        const displayCity = {
          cityName: cityInfo?.cityName || "الاسكندرية",
          temperature:
            useAuto && autoWeather?.temp
              ? autoWeather.temp
              : cityInfo?.temperature || "25",
          conditionText:
            useAuto && autoWeather?.condition
              ? autoWeather.condition === "sun"
                ? "صافي"
                : autoWeather.condition === "mostly_sunny"
                  ? "غالباً صافي"
                  : autoWeather.condition === "partly_cloudy"
                    ? "غائم جزئياً"
                    : autoWeather.condition === "cloudy"
                      ? "غائم"
                      : autoWeather.condition === "foggy"
                        ? "ضباب"
                        : autoWeather.condition === "drizzle"
                          ? "رذاذ"
                          : autoWeather.condition === "rainy"
                            ? "ممطر"
                            : autoWeather.condition === "snowy"
                              ? "ثلوج"
                              : autoWeather.condition === "showers"
                                ? "زخات مطر"
                                : autoWeather.condition === "thunderstorm"
                                  ? "عواصف رعدية"
                                  : "غائم"
              : cityInfo?.condition || "صافي",
          sunrise:
            useAuto && autoWeather?.sunrise
              ? autoWeather.sunrise
              : cityInfo?.sunrise || "06:30 AM",
          sunset:
            useAuto && autoWeather?.sunset
              ? autoWeather.sunset
              : cityInfo?.sunset || "07:15 PM",
          image:
            cityInfo?.image ||
            "https://images.unsplash.com/photo-1572214350916-571eac7bfced?q=80&w=1000&auto=format&fit=crop",
          weatherBg: cityInfo?.weatherBg || "",
          description:
            cityInfo?.description ||
            "عروس البحر الأبيض المتوسط وعاصمة الرياضة والثقافة.",
        };

        const tempInt = parseInt(displayCity.temperature) || 25;
        let cardBg = "";
        let iconBg = "";
        let iconColor = "";
        let IconElement = CloudSun;
        let textColor = "text-white";
        let subtextColor = "text-white/80";
        let effectType:
          | "sun"
          | "stars"
          | "rain"
          | "snow"
          | "storm"
          | "clouds" = "sun";

        // Simplified time phase to Day and Night only as requested
        const timePhase = isDay ? "day" : "night";

        // Theme Logic based on timePhase and condition
        if (cond === "rainy" || cond === "showers" || cond === "drizzle") {
          // Rain
          cardBg =
            timePhase === "night"
              ? "from-slate-900 via-blue-950 to-black border-blue-900/30"
              : "from-blue-600 via-blue-800 to-indigo-900 border-blue-400/40";
          iconBg = "bg-white/10 backdrop-blur-xl ring-1 ring-white/20";
          iconColor = "text-blue-100";
          IconElement = CloudRain;
          effectType = "rain";
        } else if (cond === "thunderstorm") {
          // Storms
          cardBg =
            timePhase === "night"
              ? "from-slate-950 via-gray-900 to-black border-slate-700/50"
              : "from-slate-800 via-slate-900 to-black border-slate-600/50";
          iconBg = "bg-yellow-400/20 backdrop-blur-xl ring-1 ring-yellow-400/30";
          iconColor = "text-yellow-400 shadow-[0_0_15px_rgba(250,204,21,0.5)]";
          IconElement = CloudLightning;
          effectType = "storm";
        } else if (cond === "snowy") {
          // Snow
          cardBg =
            timePhase === "night"
              ? "from-slate-900 via-blue-950 to-slate-900 border-white/20"
              : "from-sky-50 via-white to-blue-50 border-white/60";
          iconBg = "bg-white/20 backdrop-blur-xl ring-1 ring-white/30";
          iconColor = timePhase === "night" ? "text-blue-200" : "text-sky-600";
          IconElement = Snowflake;
          effectType = "snow";
          if (timePhase === "day") {
            textColor = "text-slate-900";
            subtextColor = "text-slate-600";
          }
        } else if (cond === "cloudy" || cond === "partly_cloudy" || cond === "foggy") {
          // Clouds
          IconElement = timePhase === "night" ? CloudMoon : CloudSun;
          effectType = "clouds";
          if (timePhase === "night") {
            cardBg = "from-slate-900 via-blue-950 to-black border-blue-900/20";
            iconBg = "bg-indigo-500/10 backdrop-blur-xl ring-1 ring-white/10";
            iconColor = "text-indigo-300";
          } else {
            cardBg = "from-sky-300 via-sky-400 to-blue-500 border-sky-200/40";
            iconBg = "bg-white/20 backdrop-blur-xl ring-1 ring-white/30";
            iconColor = "text-white";
          }
        } else {
          // Clear / Sunny
          if (timePhase === "night") {
            cardBg = "from-[#0f172a] via-[#1e3a8a] to-[#020617] border-blue-500/20";
            iconBg = "bg-blue-900/40 backdrop-blur-2xl ring-1 ring-white/20 shadow-lg shadow-blue-500/20";
            iconColor = "text-blue-100";
            IconElement = Moon;
            effectType = "stars";
          } else {
            cardBg = "from-sky-400 via-sky-500 to-blue-600 border-sky-300/40";
            iconBg = "bg-yellow-400/20 backdrop-blur-2xl ring-1 ring-white/30 shadow-lg shadow-yellow-400/20";
            iconColor = "text-yellow-400 drop-shadow-[0_0_8px_rgba(250,204,21,0.5)]";
            IconElement = Sun;
            effectType = "sun";
          }
        }

        return (
          <motion.section
            key={section.id}
            variants={itemVariants}
            className="p-1" // Add padding to prevent shadow clipping
          >
            <div
              className={`relative overflow-hidden rounded-xl bg-gradient-to-br ${cardBg} shadow-sm border`}
            >
              {/* Optional Background Image */}
              {displayCity.weatherBg && (
                <div className="absolute inset-0 z-0 rounded-[inherit] overflow-hidden">
                  <img
                    src={getOptimizedImage(displayCity.weatherBg, 800) || undefined}
                    width={800}
                    height={240}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover opacity-30 mix-blend-overlay rounded-[inherit]"
                    alt=""
                    referrerPolicy="no-referrer"
                  />
                </div>
              )}

              {/* Lightweight GPU-friendly ambient backdrop */}
              <div className="absolute inset-0 z-[5] pointer-events-none overflow-hidden select-none rounded-[inherit]">
                {effectType === "sun" && (
                  <div className="absolute -top-24 -right-24 w-72 h-72 bg-yellow-300/35 blur-3xl rounded-full" />
                )}
                {effectType === "stars" && (
                  <div className="absolute -top-16 -left-16 w-64 h-64 bg-blue-400/10 blur-3xl rounded-full" />
                )}
                {(effectType === "rain" || effectType === "storm") && (
                  <div className="absolute inset-0 bg-blue-950/35 rounded-xl" />
                )}
                {effectType === "clouds" && (
                  <div className="absolute -top-12 right-8 w-64 h-32 bg-white/20 blur-2xl rounded-full" />
                )}
                {effectType === "snow" && (
                  <div className="absolute inset-0 bg-sky-200/15 rounded-xl" />
                )}
                <div className="absolute inset-0 bg-black/5 opacity-10 rounded-xl" />
              </div>

              <div className="relative p-5 z-20">
                <div className="flex items-center justify-between">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center gap-2">
                      <div className="ds-content-card p-1.5 rounded-xl bg-white/10 backdrop-blur-md border border-white/10">
                        <MapPin size={14} className={textColor} />
                      </div>
                      <h3
                        className={`ds-content-heading text-lg font-bold tracking-tight ${textColor} drop-shadow-sm`}
                      >
                        {displayCity.cityName}
                      </h3>
                    </div>

                    <div
                      className={`flex flex-col gap-0.5 ${subtextColor} text-[12px] font-bold mt-1 pr-1`}
                    >
                      <div className="flex items-center gap-2 opacity-100">
                        <span className="material-symbols-outlined !text-[12px]">
                          calendar_today
                        </span>
                        <span>
                          {new Date().toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long" })}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="material-symbols-outlined !text-[14px]">
                          schedule
                        </span>
                        <span className="font-bold tracking-wider">
                          {new Date().toLocaleTimeString("ar-EG", { hour: "numeric", minute: "2-digit" })}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="flex flex-col items-end">
                      <div className="flex items-start">
                        <span
                          className={`text-4xl font-bold ${textColor} leading-none tracking-tighter drop-shadow-sm`}
                        >
                          {displayCity.temperature}
                        </span>
                        <span
                          className={`text-xl font-bold ${textColor} mt-1 opacity-75`}
                        >
                          °
                        </span>
                      </div>
                      <span
                        className={`mt-2 text-[11px] font-bold uppercase px-3 py-1 bg-white/20 backdrop-blur-md ${textColor} rounded-xl text-center border border-white/10 shadow-lg`}
                      >
                        {displayCity.conditionText}
                      </span>
                    </div>
                    <div
                      className={`h-12 w-12 rounded-[20px] ${iconBg} flex items-center justify-center ${iconColor} shadow-sm ring-1 ring-white/30`}
                    >
                      <IconElement size={24} strokeWidth={2.5} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.section>
        );
      }

      default:
        return null;
    }
  };

  const sortedSections = resolveHomeSections(homeSections, true).sort((a, b) =>
    Number(!!b.pinned) - Number(!!a.pinned) || (a.order ?? 0) - (b.order ?? 0)
  );

  const containerVariants = {
    hidden: { opacity: 1 },
    visible: { opacity: 1 },
  } as const;

  const itemVariants = {
    hidden: { opacity: 1, y: 0 },
    visible: { opacity: 1, y: 0 },
  } as const;

  const activeSections = sortedSections.filter(section => section.active !== false);
  const renderHomeSections = (sections: HomeSection[]) => (
    <>
      {sections.map((section, index) => {
          const content = renderSection(section);
          if (!content) return null;
          return (
            <div
              key={section.id}
              className={`ds-home-section ds-home-section--${section.type} ${index > 3 ? "cv-auto" : ""}`}
              style={{ marginBottom: `${section.spacing ?? 24}px` }}
            >
              {content}
            </div>
          );
        })}
    </>
  );

  const hasContent = news.length > 0 || matches.length > 0;
  

  const isEmpty = dataLoaded && news.length === 0 && matches.length === 0;

  return (
    <div className="flex-1 w-full max-w-md md:max-w-6xl lg:max-w-7xl mx-auto flex flex-col pb-32 md:pb-16 px-0 md:px-6 bg-background-light dark:bg-background-dark min-h-screen">
      <motion.main
        variants={containerVariants}
        initial={false}
        animate="visible"
        className="club-home-main flex-1 overflow-x-hidden px-4 md:px-0 flex flex-col gap-0 pt-2 pb-6"
      >
        {renderHomeSections(activeSections)}
        {isEmpty && (
          <motion.div 
            variants={itemVariants}
            className="ds-content-card p-8 rounded-xl bg-white dark:bg-surface-dark border border-dashed border-primary/30 flex flex-col items-center text-center gap-6 mb-8"
          >
            <div className="h-20 w-20 rounded-full bg-primary/10 flex items-center justify-center text-primary">
              <span className="material-symbols-outlined !text-[40px]">newspaper</span>
            </div>
            <div className="flex flex-col gap-2">
              <h3 className="ds-content-heading text-lg font-bold text-slate-800 dark:text-white">
                {isAdmin ? 'تهيئة بيانات التطبيق' : 'لا توجد أخبار منشورة حالياً'}
              </h3>
              <p className="text-xs text-slate-400 font-bold leading-relaxed px-4">
                {isAdmin 
                  ? 'يمكنك إضافة ونشر الأخبار والمباريات أو تهيئة البيانات الأولية من لوحة التحكم.'
                  : 'تابعنا لاحقاً للاطلاع على آخر أخبار وتغطيات نادي الاتحاد السكندري.'}
              </p>
            </div>
            
            {isAdmin && (
              <div className="w-full flex flex-col gap-3">
                <Link 
                  to="/admin" 
                  className="w-full h-12 bg-primary text-white rounded-lg flex items-center justify-center gap-2 font-bold text-xs shadow-sm"
                >
                  <span className="material-symbols-outlined !text-sm">auto_fix_high</span>
                  الذهاب للوحة التحكم وبدء التغذية
                </Link>
                <div className="flex items-center gap-2 p-3 bg-accent/10 rounded-xl border border-accent/20">
                  <span className="material-symbols-outlined !text-xs text-accent">info</span>
                  <span className="text-[11px] text-accent font-bold">تحتاج إلى الضغط على "Seed Data" في لوحة التحكم</span>
                </div>
              </div>
            )}
          </motion.div>
        )}

        {/* Goal Celebration Trigger is in App.tsx */}
      


        <motion.footer data-legacy-footer="true" variants={itemVariants} className="mt-12 mb-6 text-center px-4 border-t border-slate-100 dark:border-slate-800/40 pt-8">
          <div className="flex items-center justify-center gap-2 sm:gap-4 text-[11px] sm:text-[12px] font-bold text-slate-700 dark:text-slate-300 tracking-normal sm:tracking-wider whitespace-nowrap overflow-x-auto no-scrollbar">
            <a 
              href="https://itthadalextv.com/privacy-policy" 
              className="hover:text-primary transition-colors hover:underline whitespace-nowrap shrink-0"
            >
              Privacy Policy (سياسة الخصوصية)
            </a>
            <span className="text-slate-300 dark:text-slate-700 font-normal shrink-0">|</span>
            <a 
              href="https://itthadalextv.com/terms" 
              className="hover:text-primary transition-colors hover:underline whitespace-nowrap shrink-0"
            >
              Terms of Service (شروط الخدمة)
            </a>
          </div>
          <p className="mt-2.5 text-[12px] sm:text-xs font-bold text-slate-600 dark:text-slate-300">
            تصميم وتطوير : عمر ماجد
          </p>
          <p className="mt-2 text-[12px] font-medium text-slate-400/60 dark:text-slate-500/40 uppercase tracking-tighter">
            © {new Date().getFullYear()} Ittihad Alexandria Fan App
          </p>
        </motion.footer>
      </motion.main>

      {/* Inline Video Player Modal for Home Videos Section */}
      <AnimatePresence>
        {activeHomeVideo && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleCloseHomeVideo}
            className="fixed inset-0 z-[100] flex flex-col items-center bg-black/95 backdrop-blur-md px-4 pb-4 pt-0 overflow-hidden cursor-pointer"
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-5xl h-full flex flex-col cursor-default overflow-hidden"
            >
              <div className="z-20 shrink-0 flex items-center justify-between gap-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 border-b border-white/10 bg-black/95 backdrop-blur-md text-white">
                <div className="min-w-0 flex-1">
                  <h2 className="ds-content-heading text-base sm:text-lg md:text-xl font-bold leading-snug break-words line-clamp-2">
                    {activeHomeVideo.title}
                  </h2>
                  <div className="flex items-center gap-3 text-xs text-slate-400 font-bold mt-1">
                    {activeHomeVideo.date && (
                      <span>{formatNewsRelativeDate(activeHomeVideo.date) || activeHomeVideo.date}</span>
                    )}
                    {typeof activeHomeVideo.views === "number" && activeHomeVideo.views > 0 && (
                      <span>{activeHomeVideo.views} مشاهدة</span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => handleLikeHomeVideo(e, activeHomeVideo)}
                    className={`ds-control flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                      auth.currentUser?.uid && Array.isArray(activeHomeVideo.likes) && activeHomeVideo.likes.includes(auth.currentUser.uid)
                        ? "bg-primary text-white"
                        : "bg-white/10 text-white hover:bg-white/20"
                    }`}
                  >
                    <Heart
                      size={16}
                      fill={
                        auth.currentUser?.uid && Array.isArray(activeHomeVideo.likes) && activeHomeVideo.likes.includes(auth.currentUser.uid)
                          ? "currentColor"
                          : "none"
                      }
                    />
                    {Array.isArray(activeHomeVideo.likes)
                      ? activeHomeVideo.likes.length
                      : typeof activeHomeVideo.likes === "number"
                        ? activeHomeVideo.likes
                        : 0}
                  </button>
                  <button
                    type="button"
                    onClick={handleCloseHomeVideo}
                    className="ds-control p-2.5 bg-white/10 text-white hover:bg-red-500 rounded-xl transition-all cursor-pointer"
                    aria-label="إغلاق"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 py-4 flex items-center justify-center overflow-y-auto">
                {(() => {
                  const videoSrc = activeHomeVideo.videoUrl || activeHomeVideo.url || "";
                  const embedSrc = getHomeVideoEmbedUrl(videoSrc, activeHomeVideo.source);
                  const isPortraitModal = homeVideoOrientation
                    ? homeVideoOrientation === "portrait"
                    : isVerticalVideoHint(videoSrc);

                  return (
                    <div
                      className={
                        isPortraitModal
                          ? embedSrc
                            ? "aspect-[9/16] h-[min(75vh,calc(100dvh-7.5rem))] w-auto max-w-full mx-auto rounded-xl overflow-hidden bg-slate-900 shadow-sm relative border border-white/10"
                            : "w-fit max-w-full max-h-[calc(100dvh-7.5rem)] mx-auto rounded-xl overflow-hidden bg-slate-900 shadow-sm relative border border-white/10 flex items-center justify-center"
                          : "aspect-video w-full max-h-[calc(100dvh-7.5rem)] rounded-xl overflow-hidden bg-slate-900 shadow-sm relative border border-white/10"
                      }
                    >
                      {embedSrc ? (
                        <iframe
                          src={embedSrc}
                          className="w-full h-full border-none"
                          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                          allowFullScreen
                          title={activeHomeVideo.title}
                        />
                      ) : (
                        <video
                          src={activeHomeVideo.source === "embed" ? undefined : videoSrc}
                          controls
                          autoPlay
                          playsInline
                          onLoadedMetadata={(e) => {
                            const v = e.currentTarget;
                            if (v.videoWidth > 0 && v.videoHeight > 0) {
                              setHomeVideoOrientation(v.videoHeight > v.videoWidth ? "portrait" : "landscape");
                            }
                          }}
                          className={
                            isPortraitModal
                              ? "max-h-[calc(100dvh-7.5rem)] w-auto max-w-full object-contain"
                              : "w-full h-full object-contain"
                          }
                        />
                      )}
                    </div>
                  );
                })()}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

