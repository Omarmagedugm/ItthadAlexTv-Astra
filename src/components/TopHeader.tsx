import HeaderLogo from './design/HeaderLogo';
import { canAccessAdmin } from '../lib/adminAccess';
import { useState, useEffect, lazy, Suspense } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, Search, Sun, Moon, Bell, UserRound, Settings2, X, Download } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAppStore } from '../store';
import { usePWAInstall } from '../hooks/usePWAInstall';
import DesktopNavigation from './DesktopNavigation';

const Sidebar = lazy(() => import('./Sidebar'));
const SearchDialog = lazy(() => import('./design/SearchDialog'));

export default function TopHeader(){
 const {profile,theme,toggleTheme,appSettings}=useAppStore();const {pathname}=useLocation();const [menu,setMenu]=useState(false);const [menuMounted,setMenuMounted]=useState(false);const [search,setSearch]=useState(false);const [searchMounted,setSearchMounted]=useState(false);const [headerSearchOpen,setHeaderSearchOpen]=useState(false);const [headerSearchQuery,setHeaderSearchQuery]=useState('');const [dialogQuery,setDialogQuery]=useState('');const [busy,setBusy]=useState(false);
 const { canShowInstallButton, install } = usePWAInstall();
 const openMenu=()=>{setMenuMounted(true);setMenu(true);};
 const openSearch=(query='')=>{setDialogQuery(query);setSearchMounted(true);setSearch(true);};
 useEffect(()=>{const open=()=>openMenu();const key=(e:KeyboardEvent)=>{if((e.metaKey||e.ctrlKey)&&e.key==='k'){e.preventDefault();setSearchMounted(true);setSearch(v=>!v);}};window.addEventListener('club:menu',open);window.addEventListener('keydown',key);return()=>{window.removeEventListener('club:menu',open);window.removeEventListener('keydown',key);};},[]);
 useEffect(()=>{setMenu(false);setSearch(false);setHeaderSearchOpen(false);},[pathname]);
 const notify=async()=>{if(busy)return;setBusy(true);try{const {requestNotificationPermission}=await import('../lib/onesignal');const result=await requestNotificationPermission();result.success?toast.success('تم تفعيل الإشعارات'):toast.error(result.reason==='ios_not_standalone'?'ثبّت التطبيق على الشاشة الرئيسية أولاً لتفعيل إشعارات آيفون':'تعذّر تفعيل الإشعارات، راجع إعدادات المتصفح');}catch{toast.error('تعذّر تفعيل الإشعارات');}finally{setBusy(false);}};
 const primaryLogo=appSettings.headerLogoLight||'https://res.cloudinary.com/dqj6gzwfg/image/upload/v1778009104/admin_headerLogoLight/wwc7cnjzvrod4xgzvrdb.png';
 const logo=(theme==='dark'?appSettings.headerLogoDark:primaryLogo)||primaryLogo;
 const logoText=appSettings.logoText||'قناة الاتحاد';
 const admin=canAccessAdmin(profile);
 return <><header className="ds-topbar ds-topbar--navigation" dir="rtl"><div className="ds-mobile-brand"><button onClick={openMenu} className="ds-icon-button" aria-label="فتح كل الأقسام"><Menu size={23}/></button><Link to="/"><HeaderLogo key={logo} src={logo} text={logoText}/></Link></div><Link to="/" className="ds-desktop-brand"><HeaderLogo key={logo} src={logo} text={logoText}/></Link><DesktopNavigation/><div className="ds-desktop-search-control"><button type="button" onClick={()=>setHeaderSearchOpen(value=>!value)} className="ds-icon-button" aria-label={headerSearchOpen?'إغلاق البحث':'فتح البحث'} aria-expanded={headerSearchOpen}>{headerSearchOpen?<X size={20}/>:<Search size={20}/>}</button>{headerSearchOpen&&<form className="ds-desktop-search-field" role="search" onSubmit={event=>{event.preventDefault();setHeaderSearchOpen(false);openSearch(headerSearchQuery.trim());}}><input autoFocus value={headerSearchQuery} onChange={event=>setHeaderSearchQuery(event.target.value)} placeholder="ابحث..." aria-label="ابحث في الموقع"/></form>}</div> <div className="ds-top-actions">{canShowInstallButton&&<button type="button" onClick={()=>{void install();}} className="ds-icon-button standalone:hidden" aria-label="تثبيت التطبيق" title="تثبيت التطبيق"><Download size={19}/></button>}<button onClick={()=>openSearch('')} className="ds-icon-button ds-mobile-search" aria-label="البحث"><Search size={21}/></button><button onClick={toggleTheme} className="ds-icon-button" aria-label={theme==='dark'?'تفعيل الوضع الفاتح':'تفعيل الوضع الداكن'}>{theme==='dark'?<Sun size={20}/>:<Moon size={20}/>}</button><button onClick={notify} disabled={busy} className="ds-icon-button" aria-label="تفعيل الإشعارات"><Bell size={20}/></button>{admin&&<Link to="/admin" className="ds-icon-button" aria-label="لوحة التحكم"><Settings2 size={20}/></Link>}<Link to={profile.uid?'/profile':'/auth'} className="ds-account-button" aria-label="حسابي"><UserRound size={20}/></Link></div></header>
 {menuMounted&&<Suspense fallback={null}><Sidebar isOpen={menu} onClose={()=>setMenu(false)} profile={profile}/></Suspense>}
 {searchMounted&&<Suspense fallback={null}><SearchDialog open={search} initialQuery={dialogQuery} onClose={()=>setSearch(false)}/></Suspense>}</>;
}
