import React, { useState } from 'react';
import {
  Cloud,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSun,
  Droplets,
  MapPin,
  Moon,
  Snowflake,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  Thermometer,
  Wind,
} from 'lucide-react';
import { format } from 'date-fns';
import { ar } from 'date-fns/locale';
import { getOptimizedImage } from '../lib/cloudinary';

export type WeatherVisualMode = 'auto' | 'sun' | 'stars' | 'rain' | 'wind' | 'storm' | 'clouds' | 'snow';

export interface AlexWeatherWidgetProps {
  cityName: string;
  temperature: string;
  conditionText: string;
  sunrise: string;
  sunset: string;
  weatherBg?: string;
  isDay: boolean;
  conditionKey: string;
  windSpeedKmh?: number;
  humidityPercent?: number;
  feelsLikeTemp?: string;
}

const RAIN_DROPS = [
  { left: '8%', delay: '0s', dur: '0.85s', h: 18 },
  { left: '16%', delay: '0.25s', dur: '0.78s', h: 22 },
  { left: '25%', delay: '0.1s', dur: '0.92s', h: 16 },
  { left: '34%', delay: '0.45s', dur: '0.8s', h: 20 },
  { left: '43%', delay: '0.15s', dur: '0.88s', h: 24 },
  { left: '52%', delay: '0.35s', dur: '0.75s', h: 17 },
  { left: '61%', delay: '0.05s', dur: '0.95s', h: 21 },
  { left: '70%', delay: '0.5s', dur: '0.82s', h: 19 },
  { left: '79%', delay: '0.2s', dur: '0.9s', h: 23 },
  { left: '88%', delay: '0.4s', dur: '0.77s', h: 16 },
  { left: '94%', delay: '0.6s', dur: '0.86s', h: 20 },
];

const STARS = [
  { top: '14%', left: '12%', size: 3, delay: '0s' },
  { top: '24%', left: '24%', size: 2, delay: '0.7s' },
  { top: '12%', left: '38%', size: 4, delay: '1.2s' },
  { top: '32%', left: '50%', size: 2.5, delay: '0.4s' },
  { top: '18%', left: '66%', size: 3.5, delay: '1.6s' },
  { top: '28%', left: '78%', size: 2, delay: '0.9s' },
  { top: '10%', left: '88%', size: 3, delay: '0.3s' },
  { top: '42%', left: '18%', size: 2.5, delay: '1.4s' },
  { top: '38%', left: '84%', size: 2, delay: '1.8s' },
];

const WIND_STREAKS = [
  { top: '22%', width: '42%', delay: '0s', dur: '2.2s' },
  { top: '44%', width: '56%', delay: '0.6s', dur: '2.6s' },
  { top: '65%', width: '36%', delay: '1.2s', dur: '2.0s' },
  { top: '33%', width: '48%', delay: '1.7s', dur: '2.4s' },
];

const SNOW_FLAKES = [
  { left: '10%', delay: '0s', dur: '3.8s', size: 6 },
  { left: '24%', delay: '0.8s', dur: '4.4s', size: 5 },
  { left: '39%', delay: '1.4s', dur: '3.5s', size: 7 },
  { left: '53%', delay: '0.4s', dur: '4.1s', size: 5 },
  { left: '68%', delay: '1.9s', dur: '3.9s', size: 6 },
  { left: '81%', delay: '0.9s', dur: '4.6s', size: 5 },
  { left: '91%', delay: '1.2s', dur: '3.7s', size: 6 },
];

export const AlexWeatherWidget: React.FC<AlexWeatherWidgetProps> = ({
  cityName,
  temperature,
  conditionText,
  sunrise,
  sunset,
  weatherBg,
  isDay,
  conditionKey,
  windSpeedKmh = 14,
  humidityPercent = 62,
  feelsLikeTemp,
}) => {
  const [previewMode, setPreviewMode] = useState<WeatherVisualMode>('auto');
  const [showDetails, setShowDetails] = useState(false);
  const [pulseCount, setPulseCount] = useState(0);

  // Determine natural visual mode from live weather + wind speed
  const naturalMode: Exclude<WeatherVisualMode, 'auto'> = (() => {
    if (conditionKey === 'thunderstorm') return 'storm';
    if (conditionKey === 'rainy' || conditionKey === 'showers' || conditionKey === 'drizzle') return 'rain';
    if (conditionKey === 'snowy') return 'snow';
    if (windSpeedKmh >= 24) return 'wind';
    if (conditionKey === 'cloudy' || conditionKey === 'partly_cloudy' || conditionKey === 'foggy') return 'clouds';
    return isDay ? 'sun' : 'stars';
  })();

  const activeEffect = previewMode === 'auto' ? naturalMode : previewMode;
  const activeIsDay =
    activeEffect === 'sun' ? true : activeEffect === 'stars' ? false : isDay;

  const activeConditionLabel =
    previewMode === 'auto'
      ? conditionText
      : previewMode === 'sun'
        ? 'مشمس وصافي'
        : previewMode === 'stars'
          ? 'ليل هادئ ونجوم'
          : previewMode === 'rain'
            ? 'أجواء ممطرة'
            : previewMode === 'wind'
              ? 'رياح نشطة'
              : previewMode === 'storm'
                ? 'عواصف رعدية'
                : previewMode === 'clouds'
                  ? 'غائم جزئياً'
                  : 'أجواء باردة';

  let cardBg = 'from-sky-500 via-blue-600 to-indigo-700 border-sky-300/35';
  let iconBg = 'bg-amber-300/20 backdrop-blur-xl ring-1 ring-amber-200/40';
  let iconColor = 'text-amber-300';
  let IconElement: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }> = Sun;

  if (activeEffect === 'rain') {
    cardBg = activeIsDay
      ? 'from-slate-700 via-blue-800 to-slate-900 border-sky-400/35'
      : 'from-slate-900 via-blue-950 to-slate-950 border-blue-700/35';
    iconBg = 'bg-sky-400/20 backdrop-blur-xl ring-1 ring-sky-300/35';
    iconColor = 'text-sky-200';
    IconElement = CloudRain;
  } else if (activeEffect === 'storm') {
    cardBg = 'from-slate-900 via-indigo-950 to-black border-amber-400/35';
    iconBg = 'bg-amber-400/20 backdrop-blur-xl ring-1 ring-amber-300/45';
    iconColor = 'text-amber-300';
    IconElement = CloudLightning;
  } else if (activeEffect === 'wind') {
    cardBg = activeIsDay
      ? 'from-teal-700 via-cyan-800 to-slate-900 border-cyan-300/35'
      : 'from-slate-900 via-teal-950 to-slate-950 border-teal-500/30';
    iconBg = 'bg-cyan-400/20 backdrop-blur-xl ring-1 ring-cyan-300/40';
    iconColor = 'text-cyan-200';
    IconElement = Wind;
  } else if (activeEffect === 'snow') {
    cardBg = 'from-sky-700 via-slate-700 to-indigo-900 border-sky-200/40';
    iconBg = 'bg-white/20 backdrop-blur-xl ring-1 ring-white/40';
    iconColor = 'text-sky-100';
    IconElement = Snowflake;
  } else if (activeEffect === 'clouds') {
    cardBg = activeIsDay
      ? 'from-sky-500 via-slate-600 to-blue-800 border-sky-200/35'
      : 'from-slate-900 via-slate-800 to-indigo-950 border-slate-600/35';
    iconBg = 'bg-white/15 backdrop-blur-xl ring-1 ring-white/25';
    iconColor = activeIsDay ? 'text-sky-100' : 'text-indigo-200';
    IconElement = activeIsDay ? CloudSun : CloudMoon;
  } else if (activeEffect === 'stars') {
    cardBg = 'from-[#081229] via-[#132a5e] to-[#040917] border-indigo-400/25';
    iconBg = 'bg-indigo-400/15 backdrop-blur-xl ring-1 ring-indigo-200/30';
    iconColor = 'text-amber-200';
    IconElement = Moon;
  } else {
    cardBg = 'from-sky-400 via-blue-600 to-emerald-800 border-amber-200/40';
    iconBg = 'bg-amber-300/25 backdrop-blur-xl ring-1 ring-amber-200/50';
    iconColor = 'text-amber-300';
    IconElement = Sun;
  }

  const effectModes: Array<{ id: WeatherVisualMode; label: string; icon: React.ReactNode }> = [
    { id: 'auto', label: 'تلقائي', icon: <Sparkles size={12} /> },
    { id: 'sun', label: 'شمس', icon: <Sun size={12} /> },
    { id: 'stars', label: 'قمر', icon: <Moon size={12} /> },
    { id: 'rain', label: 'مطر', icon: <CloudRain size={12} /> },
    { id: 'wind', label: 'رياح', icon: <Wind size={12} /> },
    { id: 'clouds', label: 'سحب', icon: <Cloud size={12} /> },
  ];

  return (
    <div className="p-1">
      <div
        onClick={() => setShowDetails((prev) => !prev)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setShowDetails((prev) => !prev);
          }
        }}
        aria-expanded={showDetails}
        aria-label={`طقس ${cityName}: ${temperature} درجة، ${activeConditionLabel}`}
        className={`alex-weather-card relative overflow-hidden rounded-2xl bg-gradient-to-br ${cardBg} shadow-md border cursor-pointer select-none transition-shadow duration-300 hover:shadow-lg`}
      >
        {/* Optional Background Image */}
        {weatherBg && (
          <div className="absolute inset-0 z-0 rounded-[inherit] overflow-hidden">
            <img
              src={getOptimizedImage(weatherBg, 800) || undefined}
              width={800}
              height={320}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover opacity-25 mix-blend-overlay rounded-[inherit]"
              alt=""
              referrerPolicy="no-referrer"
            />
          </div>
        )}

        {/* GPU-Composited Animated Weather Layers (transform + opacity only) */}
        <div
          key={`${activeEffect}-${pulseCount}`}
          className="absolute inset-0 z-[5] pointer-events-none overflow-hidden rounded-[inherit]"
          aria-hidden="true"
        >
          {/* SUN */}
          {activeEffect === 'sun' && (
            <>
              <div className="alex-sun-glow" />
              <div className="alex-sun-orb" />
              <div className="alex-sun-ring" />
            </>
          )}

          {/* MOON & TWINKLING STARS */}
          {activeEffect === 'stars' && (
            <>
              <div className="alex-moon-glow" />
              <div className="alex-moon-orb">
                <span className="alex-moon-crater" />
              </div>
              {STARS.map((star, idx) => (
                <span
                  key={idx}
                  className="alex-star"
                  style={{
                    top: star.top,
                    left: star.left,
                    width: `${star.size}px`,
                    height: `${star.size}px`,
                    animationDelay: star.delay,
                  }}
                />
              ))}
            </>
          )}

          {/* CLOUDS / FOG */}
          {(activeEffect === 'clouds' || activeEffect === 'rain' || activeEffect === 'storm') && (
            <>
              <div className="alex-cloud alex-cloud-1" />
              <div className="alex-cloud alex-cloud-2" />
            </>
          )}

          {/* RAIN & STORM */}
          {(activeEffect === 'rain' || activeEffect === 'storm') && (
            <>
              {activeEffect === 'storm' && <div className="alex-storm-flash" />}
              {RAIN_DROPS.map((drop, idx) => (
                <span
                  key={idx}
                  className="alex-raindrop"
                  style={{
                    left: drop.left,
                    height: `${drop.h}px`,
                    animationDelay: drop.delay,
                    animationDuration: drop.dur,
                  }}
                />
              ))}
            </>
          )}

          {/* WIND STREAKS */}
          {(activeEffect === 'wind' || windSpeedKmh >= 20) && (
            <>
              {WIND_STREAKS.map((streak, idx) => (
                <span
                  key={idx}
                  className="alex-wind-streak"
                  style={{
                    top: streak.top,
                    width: streak.width,
                    animationDelay: streak.delay,
                    animationDuration: streak.dur,
                  }}
                />
              ))}
            </>
          )}

          {/* SNOW */}
          {activeEffect === 'snow' &&
            SNOW_FLAKES.map((flake, idx) => (
              <span
                key={idx}
                className="alex-snowflake"
                style={{
                  left: flake.left,
                  width: `${flake.size}px`,
                  height: `${flake.size}px`,
                  animationDelay: flake.delay,
                  animationDuration: flake.dur,
                }}
              />
            ))}
        </div>

        {/* Main Content */}
        <div className="relative p-4 sm:p-5 z-20 text-white">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start justify-between gap-3 min-w-0">
              <div className="flex flex-col gap-1.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="p-1.5 rounded-xl bg-white/15 backdrop-blur-md border border-white/15 shrink-0">
                    <MapPin size={14} className="text-white" />
                  </div>
                  <h3 className="text-base sm:text-lg font-bold tracking-tight text-white drop-shadow-sm">
                    {cityName}
                  </h3>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 border border-white/15 text-[10px] font-bold text-white/90">
                    مباشر
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-white/85 text-[11px] sm:text-[12px] font-bold mt-0.5">
                  <span className="inline-flex items-center gap-1">
                    <span className="material-symbols-outlined !text-[13px]">calendar_today</span>
                    {format(new Date(), 'EEEE d MMMM', { locale: ar })}
                  </span>
                  <span className="inline-flex items-center gap-1 tracking-wider">
                    <span className="material-symbols-outlined !text-[14px]">schedule</span>
                    {format(new Date(), 'h:mm a', { locale: ar })}
                  </span>
                  <span className="inline-flex items-center gap-1 text-white/90">
                    <Wind size={12} />
                    {windSpeedKmh} كم/س
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPulseCount((c) => c + 1);
                  setShowDetails((prev) => !prev);
                }}
                aria-label="تبديل تفاصيل الطقس"
                className={`sm:hidden h-11 w-11 shrink-0 rounded-2xl ${iconBg} flex items-center justify-center ${iconColor} shadow-md transition-transform duration-300 active:scale-95`}
              >
                <IconElement size={22} strokeWidth={2.3} />
              </button>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-3.5 shrink-0">
              <div className="flex sm:flex-col items-center sm:items-end gap-2.5 sm:gap-0 w-full sm:w-auto justify-between">
                <div className="flex items-start" dir="ltr">
                  <span className="text-3xl sm:text-4xl font-extrabold text-white leading-none tracking-tighter drop-shadow-sm tabular-nums">
                    {temperature}
                  </span>
                  <span className="text-lg sm:text-xl font-bold text-white mt-0.5 opacity-80">°</span>
                </div>
                <span className="sm:mt-2 text-[11px] font-bold px-3 py-1 bg-white/20 backdrop-blur-md text-white rounded-xl text-center border border-white/15 shadow-sm whitespace-nowrap">
                  {activeConditionLabel}
                </span>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPulseCount((c) => c + 1);
                  setShowDetails((prev) => !prev);
                }}
                aria-label="تبديل تفاصيل الطقس"
                className={`hidden sm:flex h-13 w-13 rounded-2xl ${iconBg} items-center justify-center ${iconColor} shadow-md transition-transform duration-300 hover:scale-110 active:scale-95`}
              >
                <IconElement size={26} strokeWidth={2.3} />
              </button>
            </div>
          </div>

          {/* Quick Interactive Atmosphere Metrics Bar */}
          <div className="mt-4 pt-3 border-t border-white/15 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-white/90">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1 bg-black/15 px-2.5 py-1 rounded-lg">
                <Droplets size={12} className="text-sky-200" />
                رطوبة {humidityPercent}%
              </span>
              <span className="inline-flex items-center gap-1 bg-black/15 px-2.5 py-1 rounded-lg">
                <Thermometer size={12} className="text-amber-200" />
                محسوسة {feelsLikeTemp || temperature}°
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 bg-black/15 px-2.5 py-1 rounded-lg">
                <Sunrise size={12} className="text-amber-200" />
                {sunrise}
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 bg-black/15 px-2.5 py-1 rounded-lg">
                <Sunset size={12} className="text-orange-200" />
                {sunset}
              </span>
            </div>

            <span className="text-[10px] text-white/75 underline underline-offset-2">
              {showDetails ? 'إخفاء أوضاع الجو ▲' : 'تجرِبة الأجواء ▼'}
            </span>
          </div>

          {/* Interactive Weather Scene Switcher (Expandable on click) */}
          {showDetails && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="mt-3 pt-3 border-t border-white/15 flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="اختيار عرض الأجواء التفاعلي"
            >
              {effectModes.map((mode) => {
                const isSelected = previewMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      setPreviewMode(mode.id);
                      setPulseCount((c) => c + 1);
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'bg-white/15 text-white hover:bg-white/25'
                    }`}
                  >
                    {mode.icon}
                    <span>{mode.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AlexWeatherWidget;
