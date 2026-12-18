// Arabic display names for Al Ittihad players.
// Source: Sofascore squad export (2026-12-18) + names seen in match events.
// API providers return English names; this maps them to Arabic for display.
// Unmapped names are returned unchanged so nothing breaks.

const PLAYER_NAMES_AR: Record<string, string> = {
  "Abdo Hesham": "عبد الرحمن هشام",
  "Ahmed Atef": "أحمد عاطف",
  "Ahmed Eid": "أحمد عيد",
  "Ahmed Eid Nagy": "أحمد عيد ناجي",
  "Ahmed El Arabi": "أحمد العربي",
  "Ahmed El Sayed Ghabrib": "أحمد السيد غبريب",
  "Ahmed El Shazly": "أحمد الشاذلي",
  "Ahmed Hamdi": "أحمد حمدي",
  "Ahmed Menshawi": "أحمد منشاوي",
  "Ahmed Nagy": "أحمد ناجي",
  "Ali El Gabry": "علي الجابري",
  "Anas Wael": "أنس وائل",
  "Bibo Ahmed Hassan": "الحبيب أحمد حسن",
  "Hossam Hassan": "حسام حسن",
  "Ibrahim Samy": "إبراهيم سامي",
  "Isaac Johnson Saviour": "إسحاق سافيور",
  "Isaac Saviour": "إسحاق سافيور",
  "Islam Abdallah": "إسلام عبد الله",
  "Islam Samir": "إسلام سمير",
  "John Okoye Ebuka": "جون أوكوي إيبوكا",
  "Joseph Armola": "جوزيف أرومالا",
  "Joseph Arumala": "جوزيف أرومالا",
  "Kenneth Semakula": "كينيث سيماكولا",
  "Khaled Mosaad": "خالد مسعد",
  "Khalid Gaber": "خالد جابر",
  "Mahmoud Ajeeb": "محمود عجيب",
  "Mahmoud Behiry": "محمود بحيري",
  "Mahmoud Dunga": "محمود عبد العاطي",
  "Mahmoud Emad": "محمود عماد",
  "Mahmoud Gomaa": "محمود جمعة",
  "Mazen Osama": "مازن أسامة",
  "Mido Mostafa": "ميدو مصطفى",
  "Moamen Mahdy": "مؤمن مهدي",
  "Moamen Sherif": "مؤمن شريف",
  "Moataz Mohamed": "معتز محمد",
  "Mohamed El Shebini": "محمد الشيبيني",
  "Mohamed Fakhry": "محمد فخري",
  "Mohamed Hamdy Zaki": "محمد حمدي زكي",
  "Mohamed Hassan": "محمد حسن",
  "Mohamed Sadek": "محمد صادق",
  "Mohamed Toni": "محمد توني",
  "Mohamed Tony": "محمد توني",
  "Momen Awad": "مؤمن عوض",
  "Momen Mahdy": "مؤمن مهدي",
  "Momen Sherif": "مؤمن شريف",
  "Mostafa Ibrahim": "مصطفى إبراهيم",
  "Mostafa Moawad": "مصطفى معوض",
  "Nour Alaa": "نور علاء",
  "Pascal Phiri": "باسكال فيري",
  "Rudolf Mensah": "رودولف منساه",
  "Shannon Shorter": "شانون شورتر",
  "Sobhi Soliman": "صبحي سليمان",
  "Sobhy Soliman": "صبحي سليمان",
  "Trezeguet": "محمود تريزيجيه",
  "Yousry Wahid": "يسري وحيد",
  "Youssry Wahid": "يسري وحيد",
};

function normalizePlayerName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(mohammed|muhammad|mohamad)\b/g, 'mohamed')
    .replace(/\b(ahmad)\b/g, 'ahmed')
    .replace(/\b(moamen|momen|mo'men)\b/g, 'momen')
    .replace(/\b(el|al)-/g, 'el ')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const NORMALIZED_NAMES_AR: Record<string, string> = Object.fromEntries(
  Object.entries(PLAYER_NAMES_AR).map(([en, ar]) => [normalizePlayerName(en), ar]),
);

export function translatePlayerNameAr(name?: string | null): string {
  if (!name) return '';
  const trimmed = name.trim();
  // Already Arabic (or mixed with Arabic) — keep as is.
  if (/[\u0600-\u06FF]/.test(trimmed)) return trimmed;
  return NORMALIZED_NAMES_AR[normalizePlayerName(trimmed)] ?? trimmed;
}
