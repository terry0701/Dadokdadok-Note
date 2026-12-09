"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import {
  BookOpen,
  Headphones,
  Clock,
  Search,
  ScanBarcode,
  Trash2,
  Trophy,
  BookMarked,
  Plus,
  Calendar,
  PartyPopper,
  BarChart3,
  Building2,
  Settings,
  Bell,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  X,
  CheckCircle2,
  Download,
  Upload,
  FileSpreadsheet,
  Ruler,
  Table2,
  RotateCcw,
  AlertTriangle,
  HelpCircle,
  Smartphone,
} from "lucide-react";
import StarRating from "@/components/StarRating";
import BarcodeScanner from "@/components/BarcodeScanner";
import {
  unlockAudio,
  playScanBeep,
  playDiriringSound,
  playFailSound,
} from "@/lib/sound";
import {
  unlockAllBarcodeAudio,
  triggerScanBeep,
  triggerScanSuccess,
  triggerScanFail,
} from "@/lib/barcodeSound";

// ================= CONSTANTS & CATEGORIES =================
const INPUT_CATEGORIES = [
  { id: "ko_book", label: "한글책", lang: "ko" },
  { id: "en_book", label: "영어책", lang: "en" },
  { id: "intensive", label: "집중듣기", lang: "en" },
  { id: "extensive", label: "흘려듣기", lang: "en" },
  { id: "study", label: "학습", lang: "ko" },
];

const STUDY_SUBJECTS = [
  "수학",
  "연산",
  "글쓰기",
  "사회",
  "과학",
  "보카",
  "독해",
  "숙제",
  "기타",
];

const STUDY_QUICK_MINS = [1, 5, 15, 30, 60];
const DURATION_PRESETS = [30, 100, 200];

const EN_STUDY_SUBJECTS = new Set(["보카"]);
const MATH_STUDY_SUBJECTS = new Set(["수학", "연산"]);

const PORTFOLIO_VIEWS = [
  { id: "daily", label: "일별 보기" },
  { id: "monthly", label: "월간 진행률" },
  { id: "yearly_total", label: "연간 총시간" },
  { id: "daily_avg", label: "일 평균시간" },
  { id: "graph", label: "그래프 보기" },
  { id: "book_list", label: "완독 책장" },
];

const DEFAULT_PROFILES = [{ id: "child_1", name: "첫째", color: "#DC2626" }];

const DEFAULT_LIBRARIES = [
  { name: "구립도서관", loanDays: 14 },
  { name: "시립도서관", loanDays: 14 },
  { name: "영어도서관", loanDays: 14 },
  { name: "학교도서관", loanDays: 7 },
];

const PROFILE_PALETTE = [
  { color: "#DC2626", bg: "#FEF2F2", border: "#FECACA" },
  { color: "#16A34A", bg: "#F0FDF4", border: "#BBF7D0" },
  { color: "#2563EB", bg: "#EFF6FF", border: "#BFDBFE" },
  { color: "#D97706", bg: "#FFFBEB", border: "#FDE68A" },
];

const STORAGE_KEY = "dadok_note_standalone_v1";
const PAGES_CACHE_KEY = "dadok_note_pages_cache_v1";

// ================= DATE & FORMAT HELPERS =================
function getLocalDateStr(offsetDays = 0) {
  const now = new Date();
  if (offsetDays) now.setDate(now.getDate() + offsetDays);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function shiftDays(ymd, delta) {
  const [y, m, d] = String(ymd || getLocalDateStr()).split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
    dt.getDate()
  ).padStart(2, "0")}`;
}

function addDaysInclusive(dateStr, days) {
  if (!dateStr || !days || days < 1) return dateStr;
  return shiftDays(dateStr, Number(days) - 1);
}

function diffDaysInclusive(startStr, endStr) {
  if (!startStr || !endStr) return "";
  const [y1, m1, d1] = startStr.split("-").map(Number);
  const [y2, m2, d2] = endStr.split("-").map(Number);
  const diff =
    Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000) + 1;
  return diff > 0 ? String(diff) : "";
}

function getDaysInMonth(y, m) {
  return new Date(y, m, 0).getDate();
}

function getAcademicYear(ymd) {
  const [y, m] = String(ymd || "2026-03-01").split("-").map(Number);
  return m >= 3 ? y : y - 1;
}

function getAcademicMonths(acYear) {
  const list = [];
  for (let i = 0; i < 12; i++) {
    const m = ((2 + i) % 12) + 1;
    const y = m >= 3 ? acYear : acYear + 1;
    list.push({
      y,
      m,
      key: `${y}-${String(m).padStart(2, "0")}`,
      label: `${m}월`,
    });
  }
  return list;
}

function formatHM(totalMins) {
  const m = Math.round(Math.max(0, Number(totalMins) || 0));
  if (m === 0) return "-";
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h > 0 && rem > 0) return `${h}h ${rem}m`;
  if (h > 0) return `${h}h`;
  return `${rem}m`;
}

function formatKoHM(totalMins) {
  const m = Math.round(Math.max(0, Number(totalMins) || 0));
  if (m === 0) return "0분";
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h > 0 && rem > 0) return `${h}시간 ${rem}분`;
  if (h > 0) return `${h}시간`;
  return `${rem}분`;
}

function getLoanDueInfo(loan, todayYmd) {
  if (!loan?.return_due_date) return null;
  const [ty, tm, td] = todayYmd.split("-").map(Number);
  const [dy, dm, dd] = String(loan.return_due_date).slice(0, 10).split("-").map(Number);
  if (!dy || !dm || !dd) return null;
  const diffDays = Math.round(
    (new Date(dy, dm - 1, dd) - new Date(ty, tm - 1, td)) / 86400000
  );
  const dueDateStr = `${dy}.${String(dm).padStart(2, "0")}.${String(dd).padStart(2, "0")}`;

  if (diffDays < 0)
    return {
      diffDays,
      dueDateStr,
      label: `연체 ${Math.abs(diffDays)}일`,
      className: "bg-red-600 text-white",
    };
  if (diffDays === 0)
    return {
      diffDays,
      dueDateStr,
      label: "오늘 반납",
      className: "bg-red-500 text-white",
    };
  if (diffDays === 1)
    return {
      diffDays,
      dueDateStr,
      label: "내일 반납 (D-1)",
      className: "bg-[#E07A5F] text-white",
    };
  if (diffDays <= 3)
    return {
      diffDays,
      dueDateStr,
      label: `D-${diffDays}`,
      className: "bg-amber-100 text-amber-800",
    };
  return {
    diffDays,
    dueDateStr,
    label: `D-${diffDays}`,
    className: "bg-emerald-50 text-emerald-700",
  };
}

function getCachedPages(bookObj) {
  if (typeof window === "undefined" || !bookObj) return 0;
  try {
    const cache = JSON.parse(window.localStorage.getItem(PAGES_CACHE_KEY) || "{}");
    const isbn = String(bookObj.isbn || "").replace(/[^0-9Xx]/g, "");
    if (isbn && Number(cache[`isbn:${isbn}`]) > 0) return Number(cache[`isbn:${isbn}`]);
    const title = String(bookObj.title || "").replace(/\s+/g, "").toLowerCase();
    if (title && Number(cache[`title:${title}`]) > 0) return Number(cache[`title:${title}`]);
  } catch {
    // ignore
  }
  return 0;
}

function saveCachedPages(bookObj, pages) {
  const p = Number(pages) || 0;
  if (typeof window === "undefined" || p <= 0 || !bookObj) return;
  try {
    const cache = JSON.parse(window.localStorage.getItem(PAGES_CACHE_KEY) || "{}");
    const isbn = String(bookObj.isbn || "").replace(/[^0-9Xx]/g, "");
    const title = String(bookObj.title || "").replace(/\s+/g, "").toLowerCase();
    if (isbn) cache[`isbn:${isbn}`] = p;
    if (title) cache[`title:${title}`] = p;
    window.localStorage.setItem(PAGES_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore
  }
}

// ================= MAIN PAGE COMPONENT =================
export default function DadokNotePage() {
  const [showSplash, setShowSplash] = useState(true);
  const [splashFading, setSplashFading] = useState(false);

  useEffect(() => {
    const timer1 = setTimeout(() => setSplashFading(true), 1800);
    const timer2 = setTimeout(() => setShowSplash(false), 2200);
    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
    };
  }, []);

  const todayYmd = useMemo(() => getLocalDateStr(0), []);

  // Persisted states
  const [hydrated, setHydrated] = useState(false);
  const [profiles, setProfiles] = useState(DEFAULT_PROFILES);
  const [activeProfileId, setActiveProfileId] = useState("child_1");
  const [libraries, setLibraries] = useState(DEFAULT_LIBRARIES);
  const [logs, setLogs] = useState([]);
  const [studyLogs, setStudyLogs] = useState([]);
  const [challenges, setChallenges] = useState([]);
  const [loans, setLoans] = useState([]);

  // Navigation & UI states
  const [mainTab, setMainTab] = useState("input"); // input | portfolio | stats | library
  const [toast, setToast] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2600);
  };

  // Load from localStorage
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.profiles) && parsed.profiles.length > 0) {
          setProfiles(parsed.profiles);
          setActiveProfileId(parsed.activeProfileId || parsed.profiles[0].id);
        }
        if (Array.isArray(parsed.libraries) && parsed.libraries.length > 0) {
          setLibraries(parsed.libraries);
        }
        if (Array.isArray(parsed.logs)) setLogs(parsed.logs);
        if (Array.isArray(parsed.studyLogs)) setStudyLogs(parsed.studyLogs);
        if (Array.isArray(parsed.challenges)) setChallenges(parsed.challenges);
        if (Array.isArray(parsed.loans)) setLoans(parsed.loans);
      }
    } catch {
      // ignore
    } finally {
      setHydrated(true);
    }
  }, []);

  // Save to localStorage
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          profiles,
          activeProfileId,
          libraries,
          logs,
          studyLogs,
          challenges,
          loans,
        })
      );
    } catch {
      // ignore
    }
  }, [hydrated, profiles, activeProfileId, libraries, logs, studyLogs, challenges, loans]);

  // Browser notification on D-1 / D-Day loans (if permission granted)
  useEffect(() => {
    if (!hydrated || typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    const active = loans.filter((l) => !l.is_returned);
    if (active.length === 0) return;

    const notifyKey = `dadok_note_due_notified_${todayYmd}`;
    if (window.localStorage.getItem(notifyKey)) return;

    const urgent = active.filter((l) => {
      const info = getLoanDueInfo(l, todayYmd);
      return info && info.diffDays <= 1;
    });

    if (urgent.length > 0) {
      try {
        const libs = [...new Set(urgent.map((u) => u.library_name).filter(Boolean))].join(", ");
        new Notification("다독다독 반납 알림", {
          body: `${libs || "도서관"} 반납 예정(내일·오늘) 도서 ${urgent.length}권이 있어요!`,
        });
        window.localStorage.setItem(notifyKey, "1");
      } catch {
        // ignore
      }
    }
  }, [hydrated, loans, todayYmd]);

  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) || profiles[0];
  const profileLogs = useMemo(
    () => logs.filter((l) => l.profile_id === activeProfile?.id),
    [logs, activeProfile]
  );
  const profileStudyLogs = useMemo(
    () => studyLogs.filter((s) => s.profile_id === activeProfile?.id),
    [studyLogs, activeProfile]
  );
  const profileChallenges = useMemo(
    () => challenges.filter((c) => c.profile_id === activeProfile?.id),
    [challenges, activeProfile]
  );

  // Urgent library loans banner
  const urgentLoans = useMemo(() => {
    return loans.filter((l) => {
      if (l.is_returned) return false;
      const due = getLoanDueInfo(l, todayYmd);
      return due && due.diffDays <= 1;
    });
  }, [loans, todayYmd]);

  // ================= 1. INPUT TAB STATES =================
  const [category, setCategory] = useState("ko_book");
  const [subMenu, setSubMenu] = useState("input"); // input | list | challenge

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const [selectedBook, setSelectedBook] = useState(null);
  const [manualTitle, setManualTitle] = useState("");
  const [manualAuthor, setManualAuthor] = useState("");
  const [startPage, setStartPage] = useState("1");
  const [endPage, setEndPage] = useState("");
  const endPageAutoFilledRef = useRef(false);
  const endPageInputRef = useRef(null);

  const [listenHours, setListenHours] = useState("");
  const [listenMinutes, setListenMinutes] = useState("");
  const [rating, setRating] = useState(4.5);
  const [reviewText, setReviewText] = useState("");
  const [loggedDate, setLoggedDate] = useState(todayYmd);
  const [showInProgress, setShowInProgress] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedLogIds, setSelectedLogIds] = useState([]);

  // Barcode scanner for InputTab
  const [inputScannerOpen, setInputScannerOpen] = useState(false);
  const [inputScanPicker, setInputScanPicker] = useState(null); // { query, items }

  // Ultra-simple Study states
  const [studySubject, setStudySubject] = useState("수학");
  const [studyDate, setStudyDate] = useState(todayYmd);
  const [studyAccumMode, setStudyAccumMode] = useState(false);
  const [studyAccumMins, setStudyAccumMins] = useState(0);
  const [studyHistoryFilter, setStudyHistoryFilter] = useState("all");

  // Challenge form states
  const [showNewChallenge, setShowNewChallenge] = useState(false);
  const [chTitle, setChTitle] = useState("");
  const [chStartDate, setChStartDate] = useState(todayYmd);
  const [chDurationDays, setChDurationDays] = useState("100");
  const [chEndDate, setChEndDate] = useState(() => addDaysInclusive(todayYmd, 100));
  const [chTargetType, setChTargetType] = useState("count");
  const [chTargetValue, setChTargetValue] = useState("30");

  const currentCatObj = INPUT_CATEGORIES.find((c) => c.id === category);
  const isListening = category === "intensive" || category === "extensive";
  const hasChallengeMenu = category === "ko_book" || category === "en_book";

  const getNextPageRange = (bookObj, targetCat) => {
    const totalPages = Number(bookObj?.pages) || getCachedPages(bookObj) || 0;
    const bIsbn = String(bookObj?.isbn || "").replace(/[^0-9Xx]/g, "");
    const bTitle = String(bookObj?.title || "").trim().toLowerCase();

    const matched = profileLogs.filter((l) => {
      if (targetCat && l.log_type !== targetCat) return false;
      const lIsbn = String(l.books?.isbn || "").replace(/[^0-9Xx]/g, "");
      if (bIsbn && lIsbn && bIsbn === lIsbn) return true;
      const lTitle = String(l.books?.title || "").trim().toLowerCase();
      return Boolean(bTitle && lTitle && lTitle === bTitle);
    });

    let accumulated = 0;
    for (const l of matched) {
      if (l.status === "completed") break;
      accumulated += Number(l.pages_read) || 0;
    }

    if (accumulated > 0 && (totalPages <= 0 || accumulated < totalPages)) {
      return {
        start: String(accumulated + 1),
        end: totalPages > 0 ? String(totalPages) : "",
      };
    }
    return {
      start: "1",
      end: totalPages > 0 ? String(totalPages) : "",
    };
  };

  const calcRangePages = (sVal, eVal) => {
    const eNum = Number(eVal) || 0;
    const sNum = Number(sVal) || 1;
    if (eNum <= 0) return 0;
    return eNum >= sNum ? eNum - sNum + 1 : eNum;
  };

  const resetReadingForm = () => {
    setSelectedBook(null);
    setManualTitle("");
    setManualAuthor("");
    setStartPage("1");
    setEndPage("");
    setListenHours("");
    setListenMinutes("");
    setReviewText("");
    setRating(4.5);
  };

  const applyPickedBookToForm = (book, targetCategoryOverride = null) => {
    const resolvedPages = Number(book.pages) || getCachedPages(book) || 0;
    const enriched = resolvedPages > 0 ? { ...book, pages: resolvedPages } : book;
    const nextCat =
      targetCategoryOverride ||
      (category === "intensive" || category === "extensive"
        ? category
        : enriched.language === "en"
        ? "en_book"
        : "ko_book");
    if (nextCat !== category) setCategory(nextCat);
    setSelectedBook(enriched);
    setManualTitle(enriched.title || "");
    setManualAuthor(enriched.author || "");
    const range = getNextPageRange(enriched, nextCat);
    setStartPage(range.start);
    setEndPage(range.end);
    endPageAutoFilledRef.current = Boolean(range.end);
    setSearchResults([]);
    setSearchQuery("");
    setHasSearched(false);
  };

  // Book Search via /api/search
  const handleBookSearch = async (e) => {
    e?.preventDefault?.();
    const q = searchQuery.trim();
    if (!q || isSearching) return;
    setIsSearching(true);
    setHasSearched(true);
    try {
      const targetLang = currentCatObj?.lang || "all";
      const res = await fetch(
        `/api/search?q=${encodeURIComponent(q)}&lang=${targetLang}`
      );
      let list = [];
      if (res.ok) {
        const data = await res.json();
        list = Array.isArray(data.results) ? data.results : [];
      }
      if (list.length === 0 && targetLang !== "all") {
        const fbRes = await fetch(
          `/api/search?q=${encodeURIComponent(q)}&lang=all`
        );
        if (fbRes.ok) {
          const fbData = await fbRes.json();
          list = Array.isArray(fbData.results) ? fbData.results : [];
        }
      }
      setSearchResults(list);
    } catch {
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  // InputTab Barcode Scanned -> Lookup book & play "디리링~" on success!
  const handleInputBarcodeScanned = async (rawCode) => {
    const q = String(rawCode || "").trim();
    if (!q) return;
    showToast(`🔍 도서 정보 불러오는 중... (${q})`);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}&lang=all`);
      let list = [];
      if (res.ok) {
        const data = await res.json();
        list = Array.isArray(data.results) ? data.results : [];
      }
      const cleanDigits = q.replace(/[^0-9Xx]/g, "");
      const exact = list.find(
        (b) => String(b.isbn || "").replace(/[^0-9Xx]/g, "") === cleanDigits
      );

      if (exact || list.length === 1) {
        const chosen = exact || list[0];
        applyPickedBookToForm(chosen);
        playDiriringSound();
        showToast(`📖 [${chosen.title}] 불러오기 완료!`);
      } else if (list.length > 1) {
        setInputScanPicker({ query: q, items: list.slice(0, 20) });
      } else {
        playFailSound();
        setSelectedBook({ isbn: cleanDigits, title: "", author: "", pages: 0 });
        setManualTitle("");
        showToast("검색 결과가 없어 직접 입력 또는 알라딘 찾기를 이용해 주세요.");
      }
    } catch {
      playFailSound();
      showToast("도서 조회 중 오류가 발생했어요. 직접 입력해 주세요.");
    }
  };

  const handleSaveReadingLog = (submitStatus) => {
    const finalTitle = (selectedBook?.title || manualTitle).trim();
    if (!finalTitle) {
      alert("책 제목을 검색하거나 직접 입력해 주세요.");
      return;
    }

    const totalBookPages = Number(selectedBook?.pages) || 0;
    const sNum = Number(startPage) || 1;
    let effectiveEnd = Number(endPage) || 0;

    if (submitStatus === "completed" && totalBookPages > 0 && effectiveEnd <= 0) {
      effectiveEnd = totalBookPages;
    }

    const computedPagesRead =
      category === "extensive"
        ? 0
        : calcRangePages(sNum, effectiveEnd) ||
          (submitStatus === "completed" ? totalBookPages : 0);

    if ((category === "ko_book" || category === "en_book") && computedPagesRead <= 0) {
      alert("쪽수를 입력해 주세요.");
      endPageInputRef.current?.focus();
      return;
    }

    const bookPayload = {
      isbn: selectedBook?.isbn || "",
      title: finalTitle,
      author: (manualAuthor || selectedBook?.author || "").trim(),
      publisher: selectedBook?.publisher || "",
      pages: totalBookPages || effectiveEnd || computedPagesRead || 0,
      cover_url: selectedBook?.cover_url || "",
      language: currentCatObj?.lang || "ko",
    };

    if (submitStatus === "completed" && bookPayload.pages > 0) {
      saveCachedPages(bookPayload, bookPayload.pages);
    }

    const newLog = {
      id: `log_${Date.now()}`,
      profile_id: activeProfile.id,
      log_type: category,
      status: submitStatus,
      rating: Number(rating) || 0,
      review_text: reviewText.trim(),
      pages_read: computedPagesRead,
      start_page:
        category === "extensive" ? null : computedPagesRead > 0 ? sNum : null,
      end_page:
        category === "extensive"
          ? null
          : effectiveEnd > 0
          ? effectiveEnd
          : computedPagesRead > 0
          ? sNum + computedPagesRead - 1
          : null,
      duration_minutes:
        Math.max(0, Number(listenHours) || 0) * 60 +
        Math.max(0, Number(listenMinutes) || 0),
      logged_date: loggedDate,
      created_at: new Date().toISOString(),
      books: bookPayload,
    };

    setLogs((prev) => [newLog, ...prev]);
    playDiriringSound();
    resetReadingForm();
    showToast(
      submitStatus === "completed"
        ? `📚 [${finalTitle}] 기록이 저장되었어요!`
        : `📖 [${finalTitle}] 읽는 중으로 저장되었어요!`
    );
  };

  // Instant Study Log Add
  const handleAddStudyMinutes = (mins) => {
    if (!mins || mins <= 0) return;
    const newItem = {
      id: `st_${Date.now()}`,
      profile_id: activeProfile.id,
      subject: studySubject,
      minutes: mins,
      logged_date: studyDate,
      created_at: new Date().toISOString(),
    };
    setStudyLogs((prev) => [newItem, ...prev]);
    setStudyAccumMins(0);
    playDiriringSound();
    showToast(`✏️ ${activeProfile.name} · ${studySubject} ${formatKoHM(mins)} 입력 완료!`);
  };

  const categoryLogs = useMemo(
    () => profileLogs.filter((l) => l.log_type === category),
    [profileLogs, category]
  );
  const inProgressLogs = useMemo(
    () => profileLogs.filter((l) => l.log_type === category && l.status === "reading"),
    [profileLogs, category]
  );

  const currentChallengeLang = category === "en_book" ? "en" : "ko";
  const currentChallenges = profileChallenges.filter(
    (c) => c.language === currentChallengeLang
  );

  const calcChallengeProgress = (ch) => {
    const matched = profileLogs.filter((l) => {
      if (!l.logged_date || l.logged_date < ch.start_date || l.logged_date > ch.end_date)
        return false;
      if (ch.language === "ko") return l.log_type === "ko_book";
      return l.log_type === "en_book" || l.log_type === "intensive";
    });
    if (ch.target_type === "pages") {
      return matched.reduce(
        (sum, l) => sum + Number(l.pages_read || l.books?.pages || 0),
        0
      );
    }
    return matched.length;
  };

  const handleCreateChallenge = (e) => {
    e.preventDefault();
    const targetNum = Number(chTargetValue);
    if (!targetNum || targetNum <= 0) return;
    const unit = chTargetType === "pages" ? "쪽" : "권";
    const daysLabel = chDurationDays ? `${chDurationDays}일 동안 ` : "";
    const autoTitle =
      chTitle.trim() ||
      `${daysLabel}${currentChallengeLang === "en" ? "영어책" : "한글책"} ${targetNum}${unit} 도전`;

    const newCh = {
      id: `ch_${Date.now()}`,
      profile_id: activeProfile.id,
      language: currentChallengeLang,
      title: autoTitle,
      start_date: chStartDate,
      end_date: chEndDate,
      target_type: chTargetType,
      target_value: targetNum,
    };
    setChallenges((prev) => [newCh, ...prev]);
    setChTitle("");
    setShowNewChallenge(false);
    showToast(`🏆 [${autoTitle}] 목표가 등록되었어요!`);
  };

  // ================= 2. PORTFOLIO & STATS AGGREGATION =================
  const [pfView, setPfView] = useState("daily");
  const [selectedDate, setSelectedDate] = useState(todayYmd);
  const [calYear, setCalYear] = useState(() => Number(todayYmd.slice(0, 4)));
  const [calMonth, setCalMonth] = useState(() => Number(todayYmd.slice(5, 7)));
  const [acYear, setAcYear] = useState(() => getAcademicYear(todayYmd));
  const [pfBookFilter, setPfBookFilter] = useState("all");

  const [avgPeriod, setAvgPeriod] = useState("week");
  const [periodMode, setPeriodMode] = useState("monthly");
  const [metricMode, setMetricMode] = useState("pages");

  const byDate = useMemo(() => {
    const map = {};
    const ensure = (d) => {
      if (!map[d]) {
        map[d] = {
          reading: [],
          study: [],
          extensiveMins: 0,
          intensiveMins: 0,
          enBookMins: 0,
          koBookMins: 0,
          enBookPages: 0,
          koBookPages: 0,
          enBookCount: 0,
          koBookCount: 0,
          enStudyMins: 0,
          mathStudyMins: 0,
          otherStudyMins: 0,
          subjectMins: {},
        };
      }
      return map[d];
    };

    for (const l of profileLogs) {
      if (!l.logged_date) continue;
      const d = ensure(l.logged_date);
      d.reading.push(l);
      const mins = Number(l.duration_minutes) || 0;
      const pages = Number(l.pages_read || l.books?.pages || 0);
      if (l.log_type === "extensive") {
        d.extensiveMins += mins;
      } else if (l.log_type === "intensive") {
        d.intensiveMins += mins;
        d.enBookPages += pages;
        d.enBookCount += 1;
      } else if (l.log_type === "en_book") {
        d.enBookMins += mins;
        d.enBookPages += pages;
        d.enBookCount += 1;
      } else if (l.log_type === "ko_book") {
        d.koBookMins += mins;
        d.koBookPages += pages;
        d.koBookCount += 1;
      }
    }

    for (const s of profileStudyLogs) {
      if (!s.logged_date) continue;
      const d = ensure(s.logged_date);
      d.study.push(s);
      const mins = Number(s.minutes) || 0;
      const subj = s.subject || "기타";
      d.subjectMins[subj] = (d.subjectMins[subj] || 0) + mins;
      if (EN_STUDY_SUBJECTS.has(subj)) {
        d.enStudyMins += mins;
      } else if (MATH_STUDY_SUBJECTS.has(subj)) {
        d.mathStudyMins += mins;
      } else {
        d.otherStudyMins += mins;
      }
    }
    return map;
  }, [profileLogs, profileStudyLogs]);

  const dayData = byDate[selectedDate] || {
    reading: [],
    study: [],
    extensiveMins: 0,
    intensiveMins: 0,
    enBookMins: 0,
    koBookMins: 0,
    enBookPages: 0,
    koBookPages: 0,
    enBookCount: 0,
    koBookCount: 0,
    enStudyMins: 0,
    mathStudyMins: 0,
    otherStudyMins: 0,
    subjectMins: {},
  };

  const dayEnTotalMins =
    dayData.extensiveMins + dayData.intensiveMins + dayData.enBookMins + dayData.enStudyMins;
  const dayMathTotalMins = dayData.mathStudyMins;
  const dayOtherTotalMins = dayData.koBookMins + dayData.otherStudyMins;
  const dayAllTotalMins = dayEnTotalMins + dayMathTotalMins + dayOtherTotalMins;

  const mtdStats = useMemo(() => {
    const ym = selectedDate.slice(0, 7);
    let activeDays = 0,
      enMins = 0,
      mathMins = 0,
      otherMins = 0,
      koPages = 0,
      enPages = 0,
      koCount = 0,
      enCount = 0;
    for (const [dt, val] of Object.entries(byDate)) {
      if (!dt.startsWith(ym) || dt > selectedDate) continue;
      activeDays += 1;
      enMins += val.extensiveMins + val.intensiveMins + val.enBookMins + val.enStudyMins;
      mathMins += val.mathStudyMins;
      otherMins += val.koBookMins + val.otherStudyMins;
      koPages += val.koBookPages;
      enPages += val.enBookPages;
      koCount += val.koBookCount;
      enCount += val.enBookCount;
    }
    const denom = Math.max(1, activeDays);
    return {
      activeDays,
      avgEnMins: Math.round(enMins / denom),
      avgMathMins: Math.round(mathMins / denom),
      avgOtherMins: Math.round(otherMins / denom),
      avgTotalMins: Math.round((enMins + mathMins + otherMins) / denom),
      koPages,
      enPages,
      koCount,
      enCount,
    };
  }, [byDate, selectedDate]);

  const calendarCells = useMemo(() => {
    const firstDow = new Date(calYear, calMonth - 1, 1).getDay();
    const days = getDaysInMonth(calYear, calMonth);
    const cells = [];
    for (let i = 0; i < firstDow; i++) cells.push(null);
    for (let d = 1; d <= days; d++) cells.push(d);
    return cells;
  }, [calYear, calMonth]);

  const monthlyProgress = useMemo(() => {
    const ym = `${calYear}-${String(calMonth).padStart(2, "0")}`;
    const totalDays = getDaysInMonth(calYear, calMonth);
    const counts = { extensive: 0, intensive: 0, en_book: 0, ko_book: 0, math: 0 };
    for (const [dt, val] of Object.entries(byDate)) {
      if (!dt.startsWith(ym)) continue;
      if (val.reading.some((r) => r.log_type === "extensive")) counts.extensive += 1;
      if (val.reading.some((r) => r.log_type === "intensive")) counts.intensive += 1;
      if (val.reading.some((r) => r.log_type === "en_book")) counts.en_book += 1;
      if (val.reading.some((r) => r.log_type === "ko_book")) counts.ko_book += 1;
      if (val.mathStudyMins > 0) counts.math += 1;
    }
    const items = [
      { key: "extensive", label: "흘려듣기", done: counts.extensive },
      { key: "intensive", label: "집중듣기", done: counts.intensive },
      { key: "en_book", label: "영어책읽기", done: counts.en_book },
      { key: "ko_book", label: "한글책읽기", done: counts.ko_book },
      { key: "math", label: "수학·연산", done: counts.math },
    ].map((it) => ({
      ...it,
      missed: Math.max(0, totalDays - it.done),
      pct: Math.round((it.done / Math.max(1, totalDays)) * 100),
    }));
    return { totalDays, items };
  }, [byDate, calYear, calMonth]);

  const acMonths = useMemo(() => getAcademicMonths(acYear), [acYear]);

  const yearlyTable = useMemo(() => {
    const buckets = {};
    const keys = [
      "days",
      "extensive",
      "intensive",
      "en_book",
      "vocab",
      "en_sub",
      "ko_book",
      "math",
      "drill",
      "math_sub",
      "writing",
      "social",
      "science",
      "reading_comp",
      "homework",
      "etc",
      "total",
    ];
    for (const m of acMonths) {
      buckets[m.key] = Object.fromEntries(keys.map((k) => [k, 0]));
    }
    for (const [dt, val] of Object.entries(byDate)) {
      const b = buckets[dt.slice(0, 7)];
      if (!b) continue;
      b.days += 1;
      b.extensive += val.extensiveMins;
      b.intensive += val.intensiveMins;
      b.en_book += val.enBookMins;
      const vocab = val.subjectMins["보카"] || 0;
      b.vocab += vocab;
      b.en_sub += val.extensiveMins + val.intensiveMins + val.enBookMins + vocab;
      b.ko_book += val.koBookMins;
      const math = val.subjectMins["수학"] || 0;
      const drill = val.subjectMins["연산"] || 0;
      b.math += math;
      b.drill += drill;
      b.math_sub += math + drill;
      b.writing += val.subjectMins["글쓰기"] || 0;
      b.social += val.subjectMins["사회"] || 0;
      b.science += val.subjectMins["과학"] || 0;
      b.reading_comp += val.subjectMins["독해"] || 0;
      b.homework += val.subjectMins["숙제"] || 0;
      b.etc += val.subjectMins["기타"] || 0;
      b.total +=
        val.extensiveMins +
        val.intensiveMins +
        val.enBookMins +
        val.koBookMins +
        val.enStudyMins +
        val.mathStudyMins +
        val.otherStudyMins;
    }
    const sumRow = Object.fromEntries(keys.map((k) => [k, 0]));
    for (const m of acMonths) {
      for (const k of keys) sumRow[k] += buckets[m.key][k];
    }
    return { buckets, sumRow };
  }, [byDate, acMonths]);

  const avgSummary = useMemo(() => {
    const [y, m, d] = todayYmd.split("-").map(Number);
    const nowDt = new Date(y, m - 1, d);
    let startYmd, elapsedDays;
    if (avgPeriod === "week") {
      const dow = nowDt.getDay();
      const diffToMon = dow === 0 ? 6 : dow - 1;
      const monDt = new Date(y, m - 1, d - diffToMon);
      startYmd = `${monDt.getFullYear()}-${String(monDt.getMonth() + 1).padStart(
        2,
        "0"
      )}-${String(monDt.getDate()).padStart(2, "0")}`;
      elapsedDays = diffToMon + 1;
    } else {
      startYmd = `${y}-${String(m).padStart(2, "0")}-01`;
      elapsedDays = Math.max(1, d);
    }

    let mathMins = 0,
      otherStudyMins = 0,
      intensiveMins = 0,
      koPages = 0,
      enPages = 0;
    for (const s of profileStudyLogs) {
      if (!s.logged_date || s.logged_date < startYmd || s.logged_date > todayYmd)
        continue;
      if (MATH_STUDY_SUBJECTS.has(s.subject)) mathMins += Number(s.minutes) || 0;
      else otherStudyMins += Number(s.minutes) || 0;
    }
    for (const l of profileLogs) {
      if (!l.logged_date || l.logged_date < startYmd || l.logged_date > todayYmd)
        continue;
      const p = Number(l.pages_read || l.books?.pages || 0);
      if (l.log_type === "intensive") {
        intensiveMins += Number(l.duration_minutes) || 0;
        enPages += p;
      } else if (l.log_type === "en_book") enPages += p;
      else if (l.log_type === "ko_book") koPages += p;
    }
    const denom = Math.max(1, elapsedDays);
    return {
      elapsedDays,
      mathAvg: Math.round(mathMins / denom),
      studyTotalMins: mathMins + otherStudyMins,
      intensiveAvg: Math.round(intensiveMins / denom),
      koAvg: Math.round(koPages / denom),
      enAvg: Math.round(enPages / denom),
    };
  }, [profileLogs, profileStudyLogs, avgPeriod, todayYmd]);

  const yearlyTower = useMemo(() => {
    const curYear = todayYmd.slice(0, 4);
    let pages = 0,
      count = 0;
    profileLogs.forEach((l) => {
      if (!l.logged_date?.startsWith(curYear)) return;
      pages += Number(l.pages_read || l.books?.pages || 0);
      count += 1;
    });
    const heightCm = Number(((pages / 100) * 0.8).toFixed(1));
    let comment = "올해 첫 책탑을 차곡차곡 쌓아볼까요?";
    if (heightCm >= 120) comment = "벌써 아이 키만큼 책탑이 쌓이고 있어요! 🏆";
    else if (heightCm >= 50) comment = "책상 높이를 향해 쑥쑥 올라가고 있어요! 👏";
    else if (heightCm >= 5) comment = "멋진 책탑이 차곡차곡 쌓이고 있어요! 📚";
    return { curYear, pages, count, heightCm, comment };
  }, [profileLogs, todayYmd]);

  const ratioStats = useMemo(() => {
    let koPages = 0,
      enPages = 0,
      koCount = 0,
      enCount = 0;
    profileLogs.forEach((l) => {
      const p = Number(l.pages_read || l.books?.pages || 0);
      if (l.log_type === "ko_book") {
        koPages += p;
        koCount += 1;
      } else if (l.log_type === "en_book" || l.log_type === "intensive") {
        enPages += p;
        enCount += 1;
      }
    });
    const totalPages = koPages + enPages;
    const koPct = totalPages > 0 ? Math.round((koPages / totalPages) * 100) : 50;
    return {
      koPages,
      enPages,
      koCount,
      enCount,
      totalPages,
      koPct,
      enPct: totalPages > 0 ? 100 - koPct : 50,
    };
  }, [profileLogs]);

  const statsChartData = useMemo(() => {
    if (periodMode === "monthly") {
      const months = [];
      const [ty, tm] = todayYmd.split("-").map(Number);
      for (let i = 11; i >= 0; i--) {
        const d = new Date(ty, tm - 1 - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        months.push({ key, label: `${d.getMonth() + 1}월`, ko: 0, en: 0 });
      }
      const map = Object.fromEntries(months.map((m) => [m.key, m]));
      profileLogs.forEach((l) => {
        const bucket = map[l.logged_date?.slice(0, 7)];
        if (!bucket) return;
        const val =
          metricMode === "pages"
            ? Number(l.pages_read || l.books?.pages || 0)
            : 1;
        if (l.log_type === "ko_book") bucket.ko += val;
        else if (l.log_type === "en_book" || l.log_type === "intensive")
          bucket.en += val;
      });
      return months;
    } else {
      const curY = Number(todayYmd.slice(0, 4));
      const years = [];
      for (let y = curY - 4; y <= curY; y++) {
        years.push({ key: String(y), label: `${y}년`, ko: 0, en: 0 });
      }
      const map = Object.fromEntries(years.map((y) => [y.key, y]));
      profileLogs.forEach((l) => {
        const bucket = map[l.logged_date?.slice(0, 4)];
        if (!bucket) return;
        const val =
          metricMode === "pages"
            ? Number(l.pages_read || l.books?.pages || 0)
            : 1;
        if (l.log_type === "ko_book") bucket.ko += val;
        else if (l.log_type === "en_book" || l.log_type === "intensive")
          bucket.en += val;
      });
      return years;
    }
  }, [profileLogs, periodMode, metricMode, todayYmd]);

  const studySubjectBreakdown = useMemo(() => {
    const ym = `${calYear}-${String(calMonth).padStart(2, "0")}`;
    const map = {};
    let total = 0;
    profileStudyLogs.forEach((s) => {
      if (!s.logged_date?.startsWith(ym)) return;
      const mins = Number(s.minutes) || 0;
      map[s.subject] = (map[s.subject] || 0) + mins;
      total += mins;
    });
    const list = Object.entries(map)
      .map(([subj, mins]) => ({
        subj,
        mins,
        pct: total > 0 ? Math.round((mins / total) * 100) : 0,
      }))
      .sort((a, b) => b.mins - a.mins);
    return { total, list };
  }, [profileStudyLogs, calYear, calMonth]);

  // ================= 3. LIBRARY TAB (대출 중 전용 + 연속 바코드 스캔 + 디리링) =================
  const [selectedLibrary, setSelectedLibrary] = useState("all");
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [showReturned, setShowReturned] = useState(false);

  const [libScanMode, setLibScanMode] = useState(null); // null | 'loan' | 'return'
  const [libScanMediaType, setLibScanMediaType] = useState("book");
  const [libScanStatus, setLibScanStatus] = useState(null);
  const [isLibScanBusy, setIsLibScanBusy] = useState(false);
  const [libScanAlert, setLibScanAlert] = useState(null);
  const [libScanPicker, setLibScanPicker] = useState(null);
  const [manualLoanTitle, setManualLoanTitle] = useState("");
  const sessionScannedRef = useRef(new Set());

  const [editingDueLoan, setEditingDueLoan] = useState(null);
  const [alarmModalLoan, setAlarmModalLoan] = useState(null);
  const [notifPermission, setNotifPermission] = useState("default");

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setNotifPermission(Notification.permission);
    } else {
      setNotifPermission("unsupported");
    }
  }, []);

  const handleRequestNotif = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      showToast("각 도서 카드의 [전날알람] 버튼으로 폰 달력 알람을 등록해 보세요!");
      return;
    }
    try {
      const res = await Notification.requestPermission();
      setNotifPermission(res);
      if (res === "granted") {
        showToast("🔔 브라우저 반납 전날 알림이 켜졌어요!");
      }
    } catch {
      // ignore
    }
  };

  const activeLoans = useMemo(() => {
    return loans
      .filter((l) => {
        if (l.is_returned) return false;
        if (selectedLibrary !== "all" && l.library_name !== selectedLibrary)
          return false;
        if (ownerFilter !== "all" && l.owner_profile_id !== ownerFilter)
          return false;
        return true;
      })
      .sort((a, b) =>
        String(a.return_due_date || "").localeCompare(String(b.return_due_date || ""))
      );
  }, [loans, selectedLibrary, ownerFilter]);

  const returnedLoans = useMemo(
    () => loans.filter((l) => l.is_returned).slice(0, 20),
    [loans]
  );

  const registerNewLoanItem = ({ targetLib, isbn, title, author, pages, cover_url }) => {
    const libObj = libraries.find((l) => l.name === targetLib) || libraries[0];
    const dueYmd = shiftDays(todayYmd, libObj?.loanDays || 14);
    const newLoan = {
      id: `ln_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      library_name: libObj?.name || targetLib,
      isbn: isbn || "",
      title,
      author: author || "",
      pages: Number(pages) || 0,
      cover_url: cover_url || "",
      owner_profile_id:
        ownerFilter !== "all" ? ownerFilter : activeProfile.id,
      loan_date: todayYmd,
      return_due_date: dueYmd,
      is_returned: false,
      created_at: new Date().toISOString(),
    };
    if (newLoan.pages > 0) saveCachedPages(newLoan, newLoan.pages);
    setLoans((prev) => [newLoan, ...prev]);
    return newLoan;
  };

  // Continuous Library Scan Handler (Loan & Return) with '음(삑)' -> '디리링~'
  const handleLibraryBarcodeScanned = async (input) => {
    if (isLibScanBusy || libScanAlert || libScanPicker) return;
    const raw = String(input || "").trim();
    if (!raw) return;

    const digitsOnly = raw.replace(/[^0-9Xx]/g, "");
    const isIsbnInput =
      /^[0-9\s-]+[Xx]?$/.test(raw) && digitsOnly.length >= 10;
    let cleanCode = digitsOnly;
    if (
      isIsbnInput &&
      cleanCode.length > 13 &&
      (cleanCode.startsWith("978") || cleanCode.startsWith("979"))
    ) {
      cleanCode = cleanCode.slice(0, 13);
    }

    const queryText = isIsbnInput ? cleanCode : raw;
    const normQuery = queryText.replace(/\s+/g, "").toLowerCase();
    const targetLib =
      selectedLibrary === "all"
        ? libraries[0]?.name || "구립도서관"
        : selectedLibrary;

    // 1) DVD · 음원 모드
    if (libScanMediaType === "dvd") {
      if (libScanMode === "loan") {
        const dvdTitle = /^\[(DVD|CD|음원)\]/i.test(raw) ? raw : `[DVD] ${raw}`;
        const normDvd = dvdTitle.replace(/\s+/g, "").toLowerCase();
        const dup = loans.find(
          (l) =>
            !l.is_returned &&
            (l.title || "").replace(/\s+/g, "").toLowerCase() === normDvd
        );
        if (dup || sessionScannedRef.current.has(`dvd:${normDvd}`)) {
          playFailSound();
          setLibScanStatus({
            type: "warning",
            text: `이미 대출 목록에 있어요: ${dvdTitle}`,
          });
          return;
        }
        sessionScannedRef.current.add(`dvd:${normDvd}`);
        registerNewLoanItem({
          targetLib,
          isbn: "",
          title: dvdTitle,
          author: "DVD · 음원",
          pages: 0,
          cover_url: "",
        });
        playDiriringSound();
        setLibScanStatus({
          type: "success",
          text: `DVD 대출 등록 완료! [${dvdTitle}]`,
        });
        return;
      } else {
        const match = loans.find(
          (l) =>
            !l.is_returned &&
            (l.title || "").replace(/\s+/g, "").toLowerCase().includes(normQuery)
        );
        if (match) {
          const beepAt = await triggerScanBeep();
          const returnedStamp = new Date().toISOString();
          setLoans((prev) =>
            prev.map((l) =>
              l.id === match.id
                ? { ...l, is_returned: true, returned_at: returnedStamp }
                : l
            )
          );
          await triggerScanSuccess(beepAt);
          setLibScanStatus({
            type: "success",
            text: `반납 완료! [${match.title}] (반납 완료 목록에 저장됨)`,
          });
        } else {
          const beepAt = await triggerScanBeep();
          await triggerScanFail(beepAt);
          setLibScanStatus({
            type: "warning",
            text: `대출 목록에서 찾지 못했어요 (${raw})`,
          });
        }
        return;
      }
    }

    // 2) 대출 스캔 모드
    if (libScanMode === "loan") {
      const duplicate = loans.find((l) => {
        if (l.is_returned) return false;
        if (isIsbnInput && l.isbn && l.isbn === cleanCode) return true;
        if (
          !isIsbnInput &&
          (l.title || "").replace(/\s+/g, "").toLowerCase() === normQuery
        )
          return true;
        return false;
      });
      const sessionKey = isIsbnInput ? cleanCode : `title:${normQuery}`;
      if (duplicate || sessionScannedRef.current.has(sessionKey)) {
        const beepAt = await triggerScanBeep();
        await triggerScanFail(beepAt);
        setLibScanStatus({
          type: "warning",
          text: `이미 대출 목록에 있어요: ${duplicate?.title || queryText}`,
        });
        return;
      }

      setIsLibScanBusy(true);
      setLibScanStatus({
        type: "info",
        text: `책 정보 조회 중... (${queryText})`,
      });

      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(queryText)}&lang=all`
        );
        let apiList = [];
        if (res.ok) {
          const data = await res.json();
          apiList = Array.isArray(data.results) ? data.results : [];
        }

        if (!isIsbnInput && apiList.length > 1) {
          setLibScanStatus(null);
          setLibScanPicker({
            mode: "loan",
            query: raw,
            targetLib,
            items: apiList.slice(0, 25),
          });
          return;
        }

        const exactIsbn = isIsbnInput
          ? apiList.find(
              (b) => String(b.isbn || "").replace(/[^0-9Xx]/g, "") === cleanCode
            )
          : null;
        const found = exactIsbn || (apiList.length === 1 ? apiList[0] : null);

        if (!found && apiList.length > 1) {
          setLibScanStatus(null);
          setLibScanPicker({
            mode: "loan",
            query: queryText,
            targetLib,
            items: apiList.slice(0, 25),
          });
          return;
        }

        if (!found || !found.title) {
          playFailSound();
          setLibScanStatus(null);
          setManualLoanTitle(isIsbnInput ? "" : raw);
          setLibScanAlert({
            kind: "loan_not_found",
            isbn: isIsbnInput ? cleanCode : "",
            queryLabel: queryText,
            targetLib,
          });
          return;
        }

        const resolvedIsbn = isIsbnInput ? cleanCode : found.isbn || "";
        sessionScannedRef.current.add(sessionKey);
        if (resolvedIsbn) sessionScannedRef.current.add(resolvedIsbn);

        registerNewLoanItem({
          targetLib,
          isbn: resolvedIsbn,
          title: found.title,
          author: found.author || "",
          pages: found.pages || 0,
          cover_url: found.cover_url || "",
        });
        playDiriringSound();
        setLibScanStatus({
          type: "success",
          text: `대출 등록 완료! [${found.title}]`,
        });
      } catch {
        playFailSound();
        setLibScanStatus(null);
        setManualLoanTitle(isIsbnInput ? "" : raw);
        setLibScanAlert({
          kind: "loan_not_found",
          isbn: isIsbnInput ? cleanCode : "",
          queryLabel: queryText,
          targetLib,
        });
      } finally {
        setIsLibScanBusy(false);
      }
    } else if (libScanMode === "return") {
      // 3) 반납 체크 모드
      const matches = loans.filter((l) => {
        if (l.is_returned) return false;
        if (isIsbnInput && l.isbn === cleanCode) return true;
        if (!isIsbnInput) {
          return (l.title || "")
            .replace(/\s+/g, "")
            .toLowerCase()
            .includes(normQuery);
        }
        return false;
      });

      if (!isIsbnInput && matches.length > 1) {
        setLibScanStatus(null);
        setLibScanPicker({
          mode: "return",
          query: raw,
          targetLib,
          items: matches,
        });
      } else if (matches.length >= 1) {
        const match = matches[0];
        const beepAt = await triggerScanBeep();
        const returnedStamp = new Date().toISOString();
        setLoans((prev) =>
          prev.map((l) =>
            l.id === match.id
              ? { ...l, is_returned: true, returned_at: returnedStamp }
              : l
          )
        );
        await triggerScanSuccess(beepAt);
        setLibScanStatus({
          type: "success",
          text: `반납 완료! [${match.title}]`,
        });
      } else {
        const beepAt = await triggerScanBeep();
        await triggerScanFail(beepAt);
        setLibScanStatus(null);
        setLibScanAlert({
          kind: "return_not_found",
          isbn: isIsbnInput ? cleanCode : "",
          queryLabel: queryText,
          targetLib,
        });
      }
    }
  };

  // Library -> InputTab one-touch send
  const handleSendLoanToInput = (loan) => {
    if (loan.owner_profile_id && profiles.some((p) => p.id === loan.owner_profile_id)) {
      setActiveProfileId(loan.owner_profile_id);
    }
    const isDvd = String(loan.title || "").startsWith("[DVD]");
    const lang = /[가-힣]/.test(loan.title || "") ? "ko" : "en";
    const nextCat = isDvd ? "extensive" : lang === "en" ? "en_book" : "ko_book";
    const bookObj = {
      isbn: loan.isbn || "",
      title: loan.title || "",
      author: loan.author || "",
      pages: Number(loan.pages) || getCachedPages(loan) || 0,
      cover_url: loan.cover_url || "",
      language: lang,
    };
    setSubMenu("input");
    applyPickedBookToForm(bookObj, nextCat);
    setMainTab("input");
    showToast(`📖 [${loan.title}] 정보를 독서 입력창으로 가져왔어요!`);
  };

  // Calendar (.ics & Google Calendar) alarm for iPhone / Galaxy
  const downloadIcsForLoan = (loan) => {
    const alertDate = shiftDays(loan.return_due_date, -1).replace(/-/g, "");
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Dadokdadok//Reading Study Note//KO",
      "BEGIN:VEVENT",
      `DTSTART;VALUE=DATE:${alertDate}`,
      `SUMMARY:[도서관 내일 반납] ${loan.title} (${loan.library_name})`,
      `DESCRIPTION:${loan.library_name} 반납기한: ${loan.return_due_date}`,
      "BEGIN:VALARM",
      "TRIGGER:PT9H",
      "ACTION:DISPLAY",
      "DESCRIPTION:내일 도서관 책 반납일입니다!",
      "END:VALARM",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `반납알림_${loan.title.slice(0, 12)}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    setAlarmModalLoan(null);
    showToast("📅 폰 기본 캘린더 알람 파일을 내려받았어요!");
  };

  const openGoogleCalForLoan = (loan) => {
    const d1 = shiftDays(loan.return_due_date, -1).replace(/-/g, "");
    const d2 = loan.return_due_date.replace(/-/g, "");
    const text = encodeURIComponent(`[내일반납] ${loan.title} (${loan.library_name})`);
    const details = encodeURIComponent(
      `${loan.library_name} 반납 예정일: ${loan.return_due_date}`
    );
    window.open(
      `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${text}&dates=${d1}/${d2}&details=${details}`,
      "_blank"
    );
    setAlarmModalLoan(null);
  };

  // ================= 4. SETTINGS & BACKUP / CSV =================
  const [newChildName, setNewChildName] = useState("");
  const [newLibName, setNewLibName] = useState("");
  const [newLibDays, setNewLibDays] = useState("14");

  const handleExportCsv = () => {
    const rows = [["구분", "자녀", "날짜", "분류/과목", "제목", "저자", "쪽수", "시간(분)", "별점", "메모"]];
    logs.forEach((l) => {
      const pName = profiles.find((p) => p.id === l.profile_id)?.name || "";
      const catLabel = INPUT_CATEGORIES.find((c) => c.id === l.log_type)?.label || l.log_type;
      rows.push([
        "독서",
        pName,
        l.logged_date,
        catLabel,
        l.books?.title || "",
        l.books?.author || "",
        l.pages_read || "",
        l.duration_minutes || "",
        l.rating || "",
        l.review_text || "",
      ]);
    });
    studyLogs.forEach((s) => {
      const pName = profiles.find((p) => p.id === s.profile_id)?.name || "";
      rows.push(["학습", pName, s.logged_date, s.subject, "", "", "", s.minutes, "", ""]);
    });
    const csv =
      "\uFEFF" +
      rows
        .map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","))
        .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `다독다독_독서학습기록_${todayYmd}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("📊 엑셀(CSV) 파일을 저장했어요!");
  };

  const handleExportBackup = () => {
    const payload = JSON.stringify(
      {
        version: 1,
        exportedAt: new Date().toISOString(),
        profiles,
        activeProfileId,
        libraries,
        logs,
        studyLogs,
        challenges,
        loans,
      },
      null,
      2
    );
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `다독다독_백업_${todayYmd}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("💾 백업 파일(.json)이 저장되었어요!");
  };

  const handleImportBackup = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(String(ev.target?.result || "{}"));
        if (Array.isArray(data.profiles) && data.profiles.length > 0) {
          setProfiles(data.profiles);
          setActiveProfileId(data.profiles[0].id);
        }
        if (Array.isArray(data.libraries)) setLibraries(data.libraries);
        if (Array.isArray(data.logs)) setLogs(data.logs);
        if (Array.isArray(data.studyLogs)) setStudyLogs(data.studyLogs);
        if (Array.isArray(data.challenges)) setChallenges(data.challenges);
        if (Array.isArray(data.loans)) setLoans(data.loans);
        setSettingsOpen(false);
        playDiriringSound();
        showToast("✅ 백업 데이터를 성공적으로 복원했어요!");
      } catch {
        alert("올바른 다독다독 백업 파일(.json)이 아닙니다.");
      }
    };
    reader.readAsText(file);
  };

  const ratioText = (ko, en) => {
    if (ko <= 0 && en <= 0) return "-";
    if (ko <= 0) return "0 : 1";
    return `1 : ${(en / ko).toFixed(1)}`;
  };

  return (
    <div
      onTouchStart={unlockAudio}
      onPointerDown={unlockAudio}
      className="min-h-screen bg-[#FAF7F2] text-gray-800 flex flex-col"
    >
      {/* App Launch Splash Screen */}
      {showSplash && (
        <div
          onClick={() => setShowSplash(false)}
          className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#FAF7F2] select-none transition-opacity duration-400 ${
            splashFading ? "opacity-0 pointer-events-none" : "opacity-100"
          }`}
        >
          <div className="flex flex-col items-center justify-center space-y-4 px-6 text-center animate-fadeIn">
            {/* Book Icon Tile */}
            <div className="w-20 h-20 rounded-3xl bg-[#3A3835] text-white flex items-center justify-center shadow-xl border-2 border-white/20">
              <BookOpen size={40} className="text-[#E07A5F]" />
            </div>

            {/* Title & Subtitle */}
            <div className="space-y-1.5">
              <h1 className="text-3xl font-black tracking-tight text-[#3A3835] leading-none">
                다독다독
              </h1>
              <p className="text-xs font-extrabold text-[#E07A5F] tracking-widest uppercase">
                Reading &amp; Study Note
              </p>
            </div>

            {/* Bottom dot indicator / badge */}
            <div className="pt-2">
              <span className="inline-block rounded-full bg-[#3A3835]/8 text-[#3A3835]/70 px-3.5 py-1 text-[11px] font-bold">
                우리 아이 독서 · 학습 기록장
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[90] rounded-full bg-[#3A3835] text-white px-4 py-2.5 text-xs font-extrabold shadow-xl whitespace-nowrap">
          {toast}
        </div>
      )}

      {/* Urgent D-1 / D-day Library Return Banner */}
      {urgentLoans.length > 0 && (
        <button
          type="button"
          onClick={() => setMainTab("library")}
          className="w-full bg-[#E07A5F] text-white px-4 py-2 text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm"
        >
          <Bell size={14} className="shrink-0" />
          <span className="truncate">
            내일·오늘 반납할 도서관 책이 {urgentLoans.length}권 있어요! (눌러서 확인)
          </span>
        </button>
      )}

      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-[#3A3835] text-white px-4 pt-3.5 pb-3 shadow-md">
        <div className="max-w-lg mx-auto space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#E07A5F] text-white flex items-center justify-center shadow-sm">
                <BookOpen size={17} />
              </div>
              <div>
                <h1 className="text-base font-black tracking-tight leading-none">
                  다독다독
                </h1>
                <p className="text-[10px] font-semibold text-amber-200/85 tracking-wide mt-0.5">
                  Reading &amp; Study Note
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="rounded-xl bg-white/15 hover:bg-white/25 px-2.5 py-1.5 text-xs font-bold flex items-center gap-1 transition"
                title="사용법 및 홈 화면 추가 안내"
              >
                <HelpCircle size={14} /> 사용법
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="rounded-xl bg-white/15 hover:bg-white/25 px-2.5 py-1.5 text-xs font-bold flex items-center gap-1 transition"
              >
                <Settings size={14} /> 설정
              </button>
            </div>
          </div>

          {/* Child Profile Switcher */}
          {mainTab !== "library" && (
            <div
              className={`grid gap-1.5 ${
                profiles.length === 1
                  ? "grid-cols-1"
                  : profiles.length === 2
                  ? "grid-cols-2"
                  : "grid-cols-3"
              }`}
            >
              {profiles.map((p, idx) => {
                const active = p.id === activeProfile?.id;
                const pal = PROFILE_PALETTE[idx % PROFILE_PALETTE.length];
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setActiveProfileId(p.id)}
                    style={
                      active
                        ? {
                            backgroundColor: pal.color,
                            borderColor: pal.color,
                            color: "#FFFFFF",
                          }
                        : undefined
                    }
                    className={`py-1.5 rounded-xl text-xs font-black border transition ${
                      active
                        ? "shadow-sm"
                        : "bg-white/10 text-gray-200 border-white/15 hover:bg-white/20"
                    }`}
                  >
                    {p.name}
                  </button>
                );
              })}
            </div>
          )}

          {/* Main 4 Navigation Tabs */}
          <div className="grid grid-cols-4 gap-1 bg-black/25 p-1 rounded-xl">
            {[
              { id: "input", label: "독서 입력", icon: BookOpen },
              { id: "portfolio", label: "포트폴리오", icon: Table2 },
              { id: "stats", label: "통계", icon: BarChart3 },
              {
                id: "library",
                label: `도서관 (${loans.filter((l) => !l.is_returned).length})`,
                icon: Building2,
              },
            ].map((t) => {
              const Icon = t.icon;
              const active = mainTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setMainTab(t.id)}
                  className={`flex items-center justify-center gap-1 py-2 rounded-lg text-[11px] font-extrabold whitespace-nowrap transition ${
                    active
                      ? "bg-white text-gray-900 shadow-sm"
                      : "text-gray-300 hover:text-white"
                  }`}
                >
                  <Icon size={13} />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-lg w-full mx-auto px-4 py-4 pb-16 space-y-4">
        {/* First-time Onboarding Tip if child name is still default "첫째" and no logs yet */}
        {hydrated &&
          profiles.length === 1 &&
          profiles[0].name === "첫째" &&
          logs.length === 0 &&
          studyLogs.length === 0 && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 flex items-center justify-between gap-3">
              <div className="text-xs text-amber-900 leading-relaxed">
                👋 환영합니다! 우측 상단 <strong>[설정]</strong>에서 아이 이름과 자주 가는 도서관을 먼저 등록해 보세요.
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="shrink-0 rounded-xl bg-[#3A3835] text-white px-3 py-2 text-xs font-bold"
              >
                이름 설정
              </button>
            </div>
          )}

        {/* ==================== TAB 1: 독서 입력 (+ 초간단 학습) ==================== */}
        {mainTab === "input" && (
          <div className="space-y-2.5">
            {/* Top 5 Category Pills */}
            <div className="grid grid-cols-5 gap-1 bg-white p-1.5 rounded-2xl shadow-sm border border-gray-200/70">
              {INPUT_CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setCategory(c.id);
                    if (
                      c.id !== "ko_book" &&
                      c.id !== "en_book" &&
                      subMenu === "challenge"
                    ) {
                      setSubMenu("input");
                    }
                  }}
                  className={`py-2 rounded-xl text-xs font-bold transition ${
                    category === c.id
                      ? "bg-[#3A3835] text-white shadow-sm"
                      : "text-gray-600 hover:bg-gray-100"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            {/* ---------- 학습 (초간단 과목 + 시간 원클릭 입력) ---------- */}
            {category === "study" ? (
              <div className="space-y-3">
                <div className="rounded-3xl bg-white p-4 border border-gray-200/80 shadow-sm space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-[#3A3835]">
                      ✏️ {activeProfile.name} 공부 기록
                    </span>
                    <div className="flex items-center gap-1">
                      <input
                        type="date"
                        value={studyDate}
                        onChange={(e) => setStudyDate(e.target.value)}
                        className="rounded-xl bg-[#FAF7F2] px-2.5 py-1 text-xs font-bold text-gray-800 border border-gray-200"
                      />
                      <button
                        type="button"
                        onClick={() => setStudyDate(shiftDays(todayYmd, -1))}
                        className={`rounded-xl px-2 py-1 text-[11px] font-bold border ${
                          studyDate === shiftDays(todayYmd, -1)
                            ? "bg-[#3A3835] text-white border-[#3A3835]"
                            : "bg-[#FAF7F2] text-gray-600 border-gray-200"
                        }`}
                      >
                        어제
                      </button>
                      <button
                        type="button"
                        onClick={() => setStudyDate(todayYmd)}
                        className={`rounded-xl px-2 py-1 text-[11px] font-bold border ${
                          studyDate === todayYmd
                            ? "bg-[#3A3835] text-white border-[#3A3835]"
                            : "bg-[#FAF7F2] text-gray-600 border-gray-200"
                        }`}
                      >
                        오늘
                      </button>
                    </div>
                  </div>

                  {/* 1. 과목 선택 */}
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold text-gray-500">
                      1. 과목 선택
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {STUDY_SUBJECTS.map((subj) => (
                        <button
                          key={subj}
                          type="button"
                          onClick={() => setStudySubject(subj)}
                          className={`px-3.5 py-2 rounded-full text-xs font-extrabold border transition active:scale-95 ${
                            studySubject === subj
                              ? "bg-[#3A3835] text-white border-[#3A3835] shadow-sm"
                              : "bg-[#FAF7F2] text-gray-700 border-gray-200 hover:bg-gray-100"
                          }`}
                        >
                          {subj}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 2. 시간 버튼 클릭 */}
                  <div className="space-y-2 pt-1 border-t border-gray-100">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-bold text-gray-500">
                        2. 시간 버튼 클릭{" "}
                        {studyAccumMode ? "(합산 후 저장)" : "(누르면 바로 입력!)"}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setStudyAccumMode((v) => !v);
                          setStudyAccumMins(0);
                        }}
                        className="text-[11px] font-bold text-[#E07A5F] underline"
                      >
                        {studyAccumMode ? "원클릭 바로입력으로" : "직접 합산 입력"}
                      </button>
                    </div>

                    {!studyAccumMode ? (
                      <div className="grid grid-cols-5 gap-1.5">
                        {STUDY_QUICK_MINS.map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => handleAddStudyMinutes(m)}
                            className="rounded-2xl bg-[#FAF7F2] hover:bg-[#E07A5F] hover:text-white border border-gray-200/90 py-3 text-xs font-black text-[#3A3835] shadow-sm active:scale-95 transition"
                          >
                            {m}분
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="grid grid-cols-5 gap-1.5">
                          {STUDY_QUICK_MINS.map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setStudyAccumMins((prev) => prev + m)}
                              className="rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 py-2.5 text-xs font-black text-gray-900 active:scale-95 transition"
                            >
                              +{m}분
                            </button>
                          ))}
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setStudyAccumMins(0)}
                            className="rounded-xl bg-gray-200 px-3.5 py-2.5 text-xs font-bold text-gray-700"
                          >
                            초기화
                          </button>
                          <button
                            type="button"
                            disabled={studyAccumMins <= 0}
                            onClick={() => handleAddStudyMinutes(studyAccumMins)}
                            className="flex-1 rounded-xl bg-[#3A3835] disabled:opacity-40 py-2.5 text-xs font-black text-white"
                          >
                            {studySubject}{" "}
                            {studyAccumMins > 0
                              ? `${formatKoHM(studyAccumMins)} 입력하기`
                              : "시간 선택"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* 공부 기록 히스토리 */}
                <div className="rounded-3xl bg-white p-4 border border-gray-200/80 shadow-sm space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-black text-gray-800">
                      📚 공부 기록 히스토리 ({profileStudyLogs.length}건)
                    </p>
                    <div className="flex bg-gray-100 p-0.5 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setStudyHistoryFilter("all")}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold ${
                          studyHistoryFilter === "all"
                            ? "bg-white text-gray-900 shadow-sm"
                            : "text-gray-500"
                        }`}
                      >
                        전체
                      </button>
                      <button
                        type="button"
                        onClick={() => setStudyHistoryFilter("selected")}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold ${
                          studyHistoryFilter === "selected"
                            ? "bg-white text-gray-900 shadow-sm"
                            : "text-gray-500"
                        }`}
                      >
                        {studyDate === todayYmd
                          ? "오늘"
                          : studyDate.slice(5).replace("-", "/")}
                      </button>
                    </div>
                  </div>

                  {(() => {
                    const list =
                      studyHistoryFilter === "selected"
                        ? profileStudyLogs.filter((s) => s.logged_date === studyDate)
                        : profileStudyLogs;
                    if (list.length === 0) {
                      return (
                        <p className="text-xs text-gray-400 py-4 text-center">
                          입력된 공부 기록이 없습니다.
                        </p>
                      );
                    }
                    const grouped = list.reduce((acc, it) => {
                      const k = it.logged_date || "";
                      if (!acc[k]) acc[k] = [];
                      acc[k].push(it);
                      return acc;
                    }, {});
                    const dates = Object.keys(grouped).sort((a, b) =>
                      b.localeCompare(a)
                    );
                    return (
                      <div className="space-y-3 max-h-80 overflow-y-auto pr-0.5">
                        {dates.map((dt) => {
                          const items = grouped[dt];
                          const sumMins = items.reduce(
                            (s, x) => s + (Number(x.minutes) || 0),
                            0
                          );
                          return (
                            <div key={dt} className="space-y-1.5">
                              <div className="flex items-center justify-between px-1 text-[11px]">
                                <span className="font-black text-[#3A3835]">
                                  {dt} {dt === todayYmd ? "(오늘)" : ""}
                                </span>
                                <span className="font-bold text-gray-500">
                                  합계 {formatKoHM(sumMins)}
                                </span>
                              </div>
                              {items.map((item) => (
                                <div
                                  key={item.id}
                                  className="flex items-center justify-between bg-[#FAF7F2] rounded-xl px-3 py-2 text-xs"
                                >
                                  <span className="font-bold text-gray-800">
                                    {item.subject} ·{" "}
                                    <span className="text-[#E07A5F]">
                                      {formatKoHM(item.minutes)}
                                    </span>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setStudyLogs((prev) =>
                                        prev.filter((x) => x.id !== item.id)
                                      )
                                    }
                                    className="p-1 text-gray-300 hover:text-red-500"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              ))}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              </div>
            ) : (
              /* ---------- 한글책 / 영어책 / 집중듣기 / 흘려듣기 ---------- */
              <>
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    setInputScannerOpen(true);
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-2xl bg-[#E07A5F] hover:bg-[#d16a4f] py-3 text-xs font-black text-white shadow-sm active:scale-[0.99] transition"
                >
                  <ScanBarcode size={16} />
                  책 바코드 스캔해서 바로 입력하기
                </button>

                {/* Submenu Tabs */}
                <div className="flex border-b border-gray-200">
                  <button
                    type="button"
                    onClick={() => setSubMenu("input")}
                    className={`flex-1 py-2.5 text-sm font-bold border-b-2 transition ${
                      subMenu === "input"
                        ? "border-[#E07A5F] text-[#E07A5F]"
                        : "border-transparent text-gray-500"
                    }`}
                  >
                    입력
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubMenu("list")}
                    className={`flex-1 py-2.5 text-sm font-bold border-b-2 transition ${
                      subMenu === "list"
                        ? "border-[#E07A5F] text-[#E07A5F]"
                        : "border-transparent text-gray-500"
                    }`}
                  >
                    읽은목록 ({categoryLogs.length})
                  </button>
                  {hasChallengeMenu && (
                    <button
                      type="button"
                      onClick={() => setSubMenu("challenge")}
                      className={`flex-1 py-2.5 text-sm font-bold border-b-2 transition ${
                        subMenu === "challenge"
                          ? "border-[#E07A5F] text-[#E07A5F]"
                          : "border-transparent text-gray-500"
                      }`}
                    >
                      {category === "en_book" ? "도전영어책" : "도전한글책"} (
                      {currentChallenges.length})
                    </button>
                  )}
                </div>

                {/* SUBMENU 1: 입력 */}
                {subMenu === "input" && (
                  <div className="space-y-2.5">
                    {category !== "extensive" && !selectedBook && (
                      <button
                        type="button"
                        onClick={() => setShowInProgress((v) => !v)}
                        className="w-full flex items-center justify-between rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs font-bold text-amber-800"
                      >
                        <span className="flex items-center gap-2">
                          <BookMarked size={16} />
                          읽는 중인 책 불러오기 ({inProgressLogs.length}권)
                        </span>
                        <span>{showInProgress ? "닫기" : "펼치기"}</span>
                      </button>
                    )}

                    {showInProgress && (
                      <div className="rounded-2xl bg-white p-3 border border-amber-200 space-y-2">
                        {inProgressLogs.length === 0 ? (
                          <p className="text-xs text-gray-500 text-center py-2">
                            현재 읽는 중인 책이 없습니다.
                          </p>
                        ) : (
                          inProgressLogs.map((log) => (
                            <button
                              key={log.id}
                              type="button"
                              onClick={() => {
                                applyPickedBookToForm(log.books || {});
                                setShowInProgress(false);
                              }}
                              className="w-full flex items-center justify-between rounded-xl bg-[#FAF7F2] p-2.5 text-left hover:bg-amber-50"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-gray-900 truncate">
                                  {log.books?.title}
                                </p>
                                <p className="text-[11px] text-gray-500">
                                  {log.logged_date} · {log.start_page}~{log.end_page}쪽
                                </p>
                              </div>
                              <span className="text-xs font-bold text-[#3A3835] shrink-0 ml-2">
                                불러오기
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    )}

                    {/* Book Search Card */}
                    <div className="rounded-2xl bg-white p-2.5 shadow-sm border border-gray-200/70 space-y-2">
                      {!selectedBook && (
                        <form onSubmit={handleBookSearch} className="flex gap-2">
                          <div className="relative flex-1 min-w-0">
                            <Search
                              size={16}
                              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                            />
                            <input
                              type="text"
                              value={searchQuery}
                              onChange={(e) => setSearchQuery(e.target.value)}
                              placeholder="책 제목, 저자, ISBN 검색 (바코드는 상단 스캔)"
                              className="w-full rounded-xl bg-[#FAF7F2] pl-9 pr-3 py-2 text-sm border border-gray-200 focus:outline-none focus:border-[#3A3835]"
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={isSearching || !searchQuery.trim()}
                            className="rounded-xl bg-[#3A3835] disabled:opacity-50 px-3.5 py-2 text-xs font-bold text-white shrink-0"
                          >
                            {isSearching ? "검색 중..." : "검색"}
                          </button>
                        </form>
                      )}

                      {!selectedBook &&
                        hasSearched &&
                        !isSearching &&
                        searchResults.length === 0 && (
                          <p className="text-[11px] text-gray-500 text-center py-1.5">
                            검색 결과가 없어요. 아래 제목 칸에 직접 입력해 주세요.
                          </p>
                        )}

                      {searchResults.length > 0 && (
                        <div className="max-h-56 overflow-y-auto divide-y divide-gray-100 rounded-xl border border-gray-200">
                          {searchResults.map((b, idx) => (
                            <button
                              key={`${b.isbn || b.title}-${idx}`}
                              type="button"
                              onClick={() => applyPickedBookToForm(b)}
                              className="w-full flex items-center gap-3 p-2.5 text-left hover:bg-[#FAF7F2]"
                            >
                              {b.cover_url ? (
                                <img
                                  src={b.cover_url}
                                  alt=""
                                  className="w-9 h-12 object-cover rounded shrink-0 bg-gray-100"
                                />
                              ) : (
                                <div className="w-9 h-12 rounded bg-gray-100 flex items-center justify-center shrink-0">
                                  <BookOpen size={15} className="text-gray-400" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold text-gray-900 truncate">
                                  {b.title}
                                </p>
                                <p className="text-[11px] text-gray-500 truncate">
                                  {b.author} {b.publisher ? `· ${b.publisher}` : ""}
                                </p>
                                {b.pages > 0 && (
                                  <p className="text-[10px] text-[#3A3835] font-bold">
                                    {b.pages}쪽 자동채움
                                  </p>
                                )}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}

                      {selectedBook && selectedBook.title && (
                        <div className="rounded-xl bg-[#3A3835]/5 border border-[#3A3835]/20 p-2.5 flex items-center gap-3">
                          {selectedBook.cover_url ? (
                            <img
                              src={selectedBook.cover_url}
                              alt=""
                              className="w-8 h-11 object-cover rounded shadow-sm shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-11 rounded bg-white flex items-center justify-center shrink-0">
                              <BookOpen size={15} className="text-[#3A3835]" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-[#3A3835] truncate">
                              {selectedBook.title}
                            </p>
                            <p className="text-[11px] text-gray-500 truncate">
                              {selectedBook.author || "저자 미입력"}
                              {selectedBook.pages > 0
                                ? ` · 전체 ${selectedBook.pages}쪽`
                                : " · 쪽수 미상"}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={resetReadingForm}
                            className="text-xs text-gray-400 hover:text-gray-700 px-2"
                          >
                            취소
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Log Entry Form */}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSaveReadingLog("completed");
                      }}
                      className="rounded-2xl bg-white p-3 shadow-sm border border-gray-200/70 space-y-2.5"
                    >
                      <div>
                        <label className="block text-xs font-bold text-gray-600 mb-1">
                          {isListening ? "도서 / 음원 제목 *" : "책 제목 *"}
                        </label>
                        <input
                          type="text"
                          value={manualTitle}
                          onChange={(e) => setManualTitle(e.target.value)}
                          placeholder="검색 결과가 없으면 직접 입력"
                          className="w-full rounded-xl bg-[#FAF7F2] px-3 py-2 text-sm border border-gray-200 focus:outline-none focus:border-[#3A3835]"
                          required
                        />
                      </div>

                      {/* Page Range + Aladin Button when pages missing */}
                      {category !== "extensive" && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <label className="text-xs font-bold text-gray-600">
                              {category === "intensive"
                                ? "함께 읽은 쪽수 (선택)"
                                : "쪽수"}
                              {selectedBook?.pages > 0 && (
                                <span className="ml-1.5 font-normal text-gray-500">
                                  (전체 {selectedBook.pages}쪽)
                                </span>
                              )}
                            </label>
                            <div className="flex items-center gap-2 shrink-0">
                              {!(selectedBook?.pages > 0) &&
                                (selectedBook?.title || manualTitle || selectedBook?.isbn || "")
                                  .trim() && (() => {
                                  const lookupKey =
                                    String(selectedBook?.isbn || "").replace(
                                      /[^0-9Xx]/g,
                                      ""
                                    ) ||
                                    (selectedBook?.title || manualTitle).trim();
                                  const storeUrl = `https://www.aladin.co.kr/search/wsearchresult.aspx?SearchTarget=All&SearchWord=${encodeURIComponent(
                                    lookupKey
                                  )}`;
                                  return (
                                    <a
                                      href={storeUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 rounded-lg bg-amber-100 hover:bg-amber-200 border border-amber-300 px-2 py-0.5 text-[11px] font-bold text-amber-900 transition"
                                    >
                                      🔍 알라딘 쪽수 찾기
                                    </a>
                                  );
                                })()}
                              {calcRangePages(startPage, endPage) > 0 && (
                                <span className="text-[11px] font-bold text-[#3A3835]">
                                  이번 기록: {calcRangePages(startPage, endPage)}쪽
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              inputMode="numeric"
                              min="1"
                              value={startPage}
                              onChange={(e) => setStartPage(e.target.value)}
                              className="w-20 rounded-xl bg-[#FAF7F2] px-2.5 py-2 text-sm text-center border border-gray-200 focus:outline-none focus:border-[#3A3835]"
                            />
                            <span className="text-sm font-bold text-gray-400">~</span>
                            <input
                              ref={endPageInputRef}
                              type="number"
                              inputMode="numeric"
                              min="0"
                              value={endPage}
                              onFocus={() => {
                                if (endPageAutoFilledRef.current) {
                                  setEndPage("");
                                  endPageAutoFilledRef.current = false;
                                }
                              }}
                              onChange={(e) => {
                                endPageAutoFilledRef.current = false;
                                setEndPage(e.target.value);
                              }}
                              placeholder={
                                selectedBook?.pages > 0
                                  ? String(selectedBook.pages)
                                  : "끝 쪽"
                              }
                              className="flex-1 rounded-xl bg-[#FAF7F2] px-2.5 py-2 text-sm text-center border border-gray-200 focus:outline-none focus:border-[#3A3835]"
                            />
                            <span className="text-xs font-bold text-gray-500 shrink-0">
                              쪽
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Listening Duration */}
                      {isListening && (
                        <div className="space-y-2">
                          <label className="block text-xs font-bold text-gray-600">
                            듣기 시간{category === "intensive" ? " *" : ""}
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min="0"
                              max="24"
                              inputMode="numeric"
                              value={listenHours}
                              onChange={(e) => setListenHours(e.target.value)}
                              placeholder="0"
                              className="w-16 rounded-xl bg-[#FAF7F2] px-2 py-2 text-center text-sm font-bold border border-gray-200"
                            />
                            <span className="text-xs font-bold text-gray-700">
                              시간
                            </span>
                            <input
                              type="number"
                              min="0"
                              max="59"
                              inputMode="numeric"
                              value={listenMinutes}
                              onChange={(e) => {
                                const raw = e.target.value;
                                if (raw === "") return setListenMinutes("");
                                const val = Math.max(0, Number(raw) || 0);
                                if (val >= 60) {
                                  setListenHours(
                                    String(
                                      (Number(listenHours) || 0) +
                                        Math.floor(val / 60)
                                    )
                                  );
                                  setListenMinutes(String(val % 60));
                                } else setListenMinutes(String(val));
                              }}
                              placeholder="0"
                              className="w-16 rounded-xl bg-[#FAF7F2] px-2 py-2 text-center text-sm font-bold border border-gray-200"
                            />
                            <span className="text-xs font-bold text-gray-700">분</span>
                          </div>

                          <div className="grid grid-cols-6 gap-1">
                            {[
                              { label: "1분", mins: 1 },
                              { label: "5분", mins: 5 },
                              { label: "15분", mins: 15 },
                              { label: "30분", mins: 30 },
                              { label: "60분", mins: 60 },
                            ].map((btn) => (
                              <button
                                key={btn.label}
                                type="button"
                                onClick={() => {
                                  const cur =
                                    Math.max(0, Number(listenHours) || 0) * 60 +
                                    Math.max(0, Number(listenMinutes) || 0);
                                  const next = cur + btn.mins;
                                  setListenHours(String(Math.floor(next / 60)));
                                  setListenMinutes(String(next % 60));
                                }}
                                className="rounded-lg bg-[#FAF7F2] hover:bg-gray-100 border border-gray-300 py-1.5 text-[11px] font-bold text-gray-700 active:scale-95"
                              >
                                {btn.label}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => {
                                setListenHours("");
                                setListenMinutes("");
                              }}
                              className="rounded-lg bg-gray-200 hover:bg-gray-300 border border-gray-300 py-1.5 text-[11px] font-bold text-gray-700"
                            >
                              정정
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Date */}
                      <div>
                        <label className="block text-xs font-bold text-gray-600 mb-1">
                          {category === "intensive"
                            ? "집중듣기한 날짜"
                            : category === "extensive"
                            ? "흘려듣기한 날짜"
                            : "읽은 날짜"}
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="date"
                            value={loggedDate}
                            onChange={(e) => setLoggedDate(e.target.value)}
                            className="flex-1 min-w-0 rounded-xl bg-[#FAF7F2] px-3 py-1.5 text-sm border border-gray-200"
                          />
                          <button
                            type="button"
                            onClick={() => setLoggedDate(shiftDays(todayYmd, -1))}
                            className="rounded-xl bg-white border border-gray-300 px-3 py-2 text-xs font-bold text-gray-700 shrink-0"
                          >
                            어제
                          </button>
                          <button
                            type="button"
                            onClick={() => setLoggedDate(todayYmd)}
                            className="rounded-xl bg-white border border-gray-300 px-3 py-2 text-xs font-bold text-gray-700 shrink-0"
                          >
                            오늘
                          </button>
                        </div>
                      </div>

                      {/* Rating & Review */}
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-gray-600">평가</span>
                        <StarRating value={rating} onChange={setRating} size={22} />
                      </div>

                      <input
                        type="text"
                        value={reviewText}
                        onChange={(e) => setReviewText(e.target.value)}
                        placeholder="한줄평 / 메모 (선택)"
                        className="w-full rounded-xl bg-[#FAF7F2] px-3 py-1.5 text-sm border border-gray-200 focus:outline-none focus:border-[#3A3835]"
                      />

                      {category === "extensive" ? (
                        <div className="grid grid-cols-3 gap-2 pt-1">
                          <button
                            type="button"
                            onClick={resetReadingForm}
                            className="rounded-2xl bg-gray-200 py-2.5 text-sm font-bold text-gray-700"
                          >
                            취소
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveReadingLog("completed")}
                            className="col-span-2 rounded-2xl bg-[#3A3835] py-3 text-sm font-bold text-white shadow-md"
                          >
                            흘려듣기 저장
                          </button>
                        </div>
                      ) : (
                        <div className="grid grid-cols-3 gap-2 pt-1">
                          <button
                            type="button"
                            onClick={resetReadingForm}
                            className="rounded-2xl bg-gray-200 py-2.5 text-sm font-bold text-gray-700"
                          >
                            취소
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveReadingLog("completed")}
                            className="rounded-2xl bg-[#3A3835] py-2.5 text-sm font-bold text-white shadow-md"
                          >
                            {category === "intensive" ? "1권 다 들음" : "1권 다 읽음"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveReadingLog("reading")}
                            className="rounded-2xl bg-[#6E6A63] py-2.5 text-sm font-bold text-white shadow-sm"
                          >
                            {category === "intensive" ? "듣는 중" : "읽는 중"}
                          </button>
                        </div>
                      )}
                    </form>
                  </div>
                )}

                {/* SUBMENU 2: 읽은목록 */}
                {subMenu === "list" && (
                  <div className="space-y-2.5">
                    {categoryLogs.length > 0 && (
                      <div className="flex items-center justify-between gap-2 px-1">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectMode((v) => !v);
                            setSelectedLogIds([]);
                          }}
                          className={`rounded-xl px-3 py-1.5 text-xs font-bold border ${
                            selectMode
                              ? "bg-[#3A3835] text-white border-[#3A3835]"
                              : "bg-white text-gray-600 border-gray-200"
                          }`}
                        >
                          {selectMode ? "선택 취소" : "여러 개 선택 삭제"}
                        </button>
                        {selectMode && (
                          <button
                            type="button"
                            disabled={selectedLogIds.length === 0}
                            onClick={() => {
                              setLogs((prev) =>
                                prev.filter((l) => !selectedLogIds.includes(l.id))
                              );
                              setSelectedLogIds([]);
                              setSelectMode(false);
                              showToast("선택한 기록을 삭제했어요.");
                            }}
                            className="rounded-xl bg-red-500 disabled:opacity-40 px-3 py-1.5 text-xs font-bold text-white"
                          >
                            선택한 {selectedLogIds.length}개 삭제
                          </button>
                        )}
                      </div>
                    )}

                    {categoryLogs.length === 0 ? (
                      <div className="rounded-2xl bg-white p-8 text-center text-sm text-gray-400 border border-gray-200/70">
                        아직 기록된 {currentCatObj?.label}이 없습니다.
                      </div>
                    ) : (
                      categoryLogs.map((log) => {
                        const isChecked = selectedLogIds.includes(log.id);
                        return (
                          <div
                            key={log.id}
                            onClick={
                              selectMode
                                ? () =>
                                    setSelectedLogIds((prev) =>
                                      prev.includes(log.id)
                                        ? prev.filter((x) => x !== log.id)
                                        : [...prev, log.id]
                                    )
                                : undefined
                            }
                            className={`flex gap-3 rounded-2xl bg-white p-3.5 shadow-sm border ${
                              selectMode && isChecked
                                ? "border-red-400 bg-red-50/40"
                                : "border-gray-200/70"
                            }`}
                          >
                            {log.books?.cover_url ? (
                              <img
                                src={log.books.cover_url}
                                alt=""
                                className="w-11 h-15 object-cover rounded-lg shrink-0 bg-gray-100"
                              />
                            ) : (
                              <div className="w-11 h-15 rounded-lg bg-[#3A3835]/10 flex items-center justify-center text-[#3A3835] shrink-0">
                                {isListening ? (
                                  <Headphones size={18} />
                                ) : (
                                  <BookOpen size={18} />
                                )}
                              </div>
                            )}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <h4 className="text-sm font-bold text-gray-900 truncate">
                                  {log.books?.title}
                                </h4>
                                {!selectMode && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLogs((prev) =>
                                        prev.filter((x) => x.id !== log.id)
                                      )
                                    }
                                    className="text-gray-300 hover:text-red-500 p-0.5 shrink-0"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-gray-500">
                                <span>{log.logged_date}</span>
                                {log.pages_read > 0 && (
                                  <span className="font-bold text-[#3A3835]">
                                    {log.start_page || 1}-
                                    {log.end_page || log.pages_read}쪽
                                    {log.status === "completed" ? "(다읽음)" : ""}
                                  </span>
                                )}
                                {log.status === "reading" && (
                                  <span className="rounded bg-amber-100 px-1.5 py-0.5 font-bold text-amber-700">
                                    읽는 중
                                  </span>
                                )}
                                {log.duration_minutes > 0 && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-[#E07A5F]/10 px-1.5 py-0.5 font-bold text-[#E07A5F]">
                                    <Clock size={11} /> {log.duration_minutes}분
                                  </span>
                                )}
                              </div>
                              <div className="mt-1">
                                <StarRating
                                  value={Number(log.rating || 0)}
                                  readonly
                                  size={13}
                                />
                              </div>
                              {log.review_text && (
                                <p className="mt-1 text-xs text-gray-600">
                                  {log.review_text}
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {/* SUBMENU 3: 도전 목표 */}
                {subMenu === "challenge" && hasChallengeMenu && (
                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={() => setShowNewChallenge((v) => !v)}
                      className="w-full flex items-center justify-center gap-1.5 rounded-2xl bg-[#3A3835] py-3 text-xs font-bold text-white shadow-sm"
                    >
                      <Plus size={16} />
                      {showNewChallenge
                        ? "새 도전 닫기"
                        : `새 ${
                            category === "en_book" ? "도전영어책" : "도전한글책"
                          } 목표 만들기`}
                    </button>

                    {showNewChallenge && (
                      <form
                        onSubmit={handleCreateChallenge}
                        className="rounded-2xl bg-white p-4 shadow-sm border border-[#3A3835]/30 space-y-3"
                      >
                        <input
                          type="text"
                          value={chTitle}
                          onChange={(e) => setChTitle(e.target.value)}
                          placeholder="도전 이름 (선택 · 예: 100일 30권 읽기)"
                          className="w-full rounded-xl bg-[#FAF7F2] px-3 py-2 text-sm border border-gray-200"
                        />
                        <div className="flex items-center gap-1.5">
                          {DURATION_PRESETS.map((days) => (
                            <button
                              key={days}
                              type="button"
                              onClick={() => {
                                setChDurationDays(String(days));
                                setChEndDate(addDaysInclusive(chStartDate, days));
                              }}
                              className={`px-3 py-2 rounded-xl text-xs font-bold border ${
                                Number(chDurationDays) === days
                                  ? "bg-[#3A3835] text-white border-[#3A3835]"
                                  : "bg-[#FAF7F2] text-gray-700 border-gray-200"
                              }`}
                            >
                              {days}일
                            </button>
                          ))}
                          <input
                            type="number"
                            value={chDurationDays}
                            onChange={(e) => {
                              setChDurationDays(e.target.value);
                              if (Number(e.target.value) > 0) {
                                setChEndDate(
                                  addDaysInclusive(
                                    chStartDate,
                                    Number(e.target.value)
                                  )
                                );
                              }
                            }}
                            placeholder="직접입력(일)"
                            className="flex-1 min-w-0 rounded-xl bg-[#FAF7F2] px-2.5 py-2 text-xs font-bold border border-gray-200"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <span className="text-[10px] text-gray-400">시작일</span>
                            <input
                              type="date"
                              value={chStartDate}
                              onChange={(e) => {
                                setChStartDate(e.target.value);
                                if (Number(chDurationDays) > 0) {
                                  setChEndDate(
                                    addDaysInclusive(
                                      e.target.value,
                                      Number(chDurationDays)
                                    )
                                  );
                                }
                              }}
                              className="w-full rounded-xl bg-[#FAF7F2] px-2 py-1.5 text-xs border border-gray-200"
                            />
                          </div>
                          <div>
                            <span className="text-[10px] text-gray-400">종료일</span>
                            <input
                              type="date"
                              value={chEndDate}
                              onChange={(e) => {
                                setChEndDate(e.target.value);
                                setChDurationDays(
                                  diffDaysInclusive(chStartDate, e.target.value)
                                );
                              }}
                              className="w-full rounded-xl bg-[#FAF7F2] px-2 py-1.5 text-xs border border-gray-200"
                            />
                          </div>
                        </div>

                        <div className="flex gap-2">
                          <div className="flex bg-gray-100 p-1 rounded-xl shrink-0">
                            <button
                              type="button"
                              onClick={() => setChTargetType("count")}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                                chTargetType === "count"
                                  ? "bg-[#3A3835] text-white"
                                  : "text-gray-600"
                              }`}
                            >
                              권수
                            </button>
                            <button
                              type="button"
                              onClick={() => setChTargetType("pages")}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                                chTargetType === "pages"
                                  ? "bg-[#3A3835] text-white"
                                  : "text-gray-600"
                              }`}
                            >
                              쪽수
                            </button>
                          </div>
                          <input
                            type="number"
                            min="1"
                            value={chTargetValue}
                            onChange={(e) => setChTargetValue(e.target.value)}
                            className="flex-1 rounded-xl bg-[#FAF7F2] px-3 py-2 text-sm border border-gray-200"
                          />
                          <span className="self-center text-xs font-bold text-gray-500">
                            {chTargetType === "pages" ? "쪽" : "권"}
                          </span>
                        </div>

                        <button
                          type="submit"
                          className="w-full rounded-xl bg-[#E07A5F] py-3 text-xs font-bold text-white"
                        >
                          도전 시작하기
                        </button>
                      </form>
                    )}

                    {currentChallenges.length === 0 ? (
                      <div className="rounded-2xl bg-white p-8 text-center text-sm text-gray-400 border border-gray-200/70">
                        진행 중인 도전 목표가 없습니다.
                      </div>
                    ) : (
                      currentChallenges.map((ch) => {
                        const cur = calcChallengeProgress(ch);
                        const pct = Math.min(
                          100,
                          Math.round((cur / Math.max(1, ch.target_value)) * 100)
                        );
                        const isAchieved = cur >= ch.target_value;
                        const unit = ch.target_type === "pages" ? "쪽" : "권";
                        return (
                          <div
                            key={ch.id}
                            className={`rounded-3xl p-4 shadow-sm border ${
                              isAchieved
                                ? "bg-gradient-to-br from-[#3A3835] to-[#3B8263] text-white"
                                : "bg-white text-gray-900 border-gray-200/80"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-1.5 text-[11px]">
                                  {isAchieved && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-300 px-2 py-0.5 text-[10px] font-extrabold text-gray-900">
                                      <PartyPopper size={11} /> 달성!
                                    </span>
                                  )}
                                  <span
                                    className={
                                      isAchieved
                                        ? "text-white/80"
                                        : "text-gray-400"
                                    }
                                  >
                                    {ch.start_date} ~ {ch.end_date}
                                  </span>
                                </div>
                                <h4 className="text-sm font-extrabold mt-1">
                                  {ch.title}
                                </h4>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setChallenges((prev) =>
                                    prev.filter((x) => x.id !== ch.id)
                                  )
                                }
                                className="text-gray-300 hover:text-red-500 p-1"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                            <div className="mt-3 flex items-end justify-between text-xs">
                              <span>
                                현재{" "}
                                <strong className="text-base">
                                  {cur.toLocaleString()}
                                </strong>{" "}
                                / {ch.target_value.toLocaleString()}
                                {unit}
                              </span>
                              <span className="text-sm font-black">{pct}%</span>
                            </div>
                            <div
                              className={`mt-1.5 h-2.5 w-full rounded-full overflow-hidden ${
                                isAchieved ? "bg-white/25" : "bg-gray-100"
                              }`}
                            >
                              <div
                                className={`h-full rounded-full ${
                                  isAchieved ? "bg-amber-300" : "bg-[#3A3835]"
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ==================== TAB 2: 포트폴리오 ==================== */}
        {mainTab === "portfolio" && (
          <div className="space-y-4">
            <div className="rounded-3xl bg-white p-3.5 border border-gray-200/80 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-[#3A3835]">
                    📊 {activeProfile.name} 학습 포트폴리오
                  </h3>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    독서 · 듣기 · 공부 기록 통합 분석
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#FAF7F2] hover:bg-gray-100 border border-gray-200 px-2.5 py-1.5 text-[11px] font-bold text-[#3A3835]"
                >
                  <FileSpreadsheet size={13} className="text-emerald-600" /> 엑셀 저장
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {PORTFOLIO_VIEWS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setPfView(t.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                      pfView === t.id
                        ? "bg-[#3A3835] text-white shadow-sm"
                        : "bg-[#FAF7F2] text-gray-600 border border-gray-200"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {pfView === "daily" && (
              <div className="space-y-3.5">
                <div className="rounded-3xl bg-white p-4 border border-gray-200/80 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-gray-800 flex items-center gap-1.5">
                      <Calendar size={14} className="text-[#E07A5F]" /> 날짜 선택
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (calMonth === 1) {
                            setCalYear((y) => y - 1);
                            setCalMonth(12);
                          } else setCalMonth((m) => m - 1);
                        }}
                        className="p-1 rounded-lg hover:bg-gray-100"
                      >
                        <ChevronLeft size={16} />
                      </button>
                      <span className="text-xs font-black">
                        {calYear}년 {calMonth}월
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (calMonth === 12) {
                            setCalYear((y) => y + 1);
                            setCalMonth(1);
                          } else setCalMonth((m) => m + 1);
                        }}
                        className="p-1 rounded-lg hover:bg-gray-100"
                      >
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-gray-400">
                    {["일", "월", "화", "수", "목", "금", "토"].map((d) => (
                      <div key={d}>{d}</div>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-1">
                    {calendarCells.map((day, idx) => {
                      if (!day) return <div key={`e-${idx}`} />;
                      const ymd = `${calYear}-${String(calMonth).padStart(
                        2,
                        "0"
                      )}-${String(day).padStart(2, "0")}`;
                      const cell = byDate[ymd];
                      const hasRead = Boolean(cell?.reading?.length);
                      const hasStudy = Boolean(cell?.study?.length);
                      const active = selectedDate === ymd;
                      return (
                        <button
                          key={ymd}
                          type="button"
                          onClick={() => setSelectedDate(ymd)}
                          className={`h-9 rounded-xl text-xs font-bold flex flex-col items-center justify-center transition ${
                            active
                              ? "bg-[#3A3835] text-white"
                              : hasRead || hasStudy
                              ? "bg-amber-50 text-[#3A3835]"
                              : "text-gray-500 hover:bg-gray-50"
                          }`}
                        >
                          <span>{day}</span>
                          {(hasRead || hasStudy) && (
                            <span className="flex gap-0.5 mt-0.5">
                              {hasRead && (
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    active ? "bg-amber-300" : "bg-[#E07A5F]"
                                  }`}
                                />
                              )}
                              {hasStudy && (
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    active ? "bg-emerald-300" : "bg-emerald-600"
                                  }`}
                                />
                              )}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 학습시간 요약 & 책벌레 분석 */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-3xl bg-white p-4 border border-gray-200/80 shadow-sm">
                    <p className="text-xs font-black text-gray-800 mb-2">
                      ⏱️ 학습 시간 요약 ({selectedDate})
                    </p>
                    <table className="w-full text-xs text-center border-collapse">
                      <thead>
                        <tr className="bg-[#FAF7F2] text-gray-500">
                          <th className="py-1.5 rounded-l-lg">구분</th>
                          <th className="py-1.5">당일</th>
                          <th className="py-1.5 rounded-r-lg">월 평균</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 font-bold">
                        <tr>
                          <td className="py-1.5 text-gray-600">영어</td>
                          <td className="py-1.5">{formatHM(dayEnTotalMins)}</td>
                          <td className="py-1.5 text-gray-500">
                            {formatHM(mtdStats.avgEnMins)}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-1.5 text-gray-600">수학</td>
                          <td className="py-1.5">{formatHM(dayMathTotalMins)}</td>
                          <td className="py-1.5 text-gray-500">
                            {formatHM(mtdStats.avgMathMins)}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-1.5 text-gray-600">그 외</td>
                          <td className="py-1.5">{formatHM(dayOtherTotalMins)}</td>
                          <td className="py-1.5 text-gray-500">
                            {formatHM(mtdStats.avgOtherMins)}
                          </td>
                        </tr>
                        <tr className="bg-amber-50/60">
                          <td className="py-1.5 text-[#3A3835]">전체</td>
                          <td className="py-1.5 text-[#E07A5F]">
                            {formatHM(dayAllTotalMins)}
                          </td>
                          <td className="py-1.5 text-[#3A3835]">
                            {formatHM(mtdStats.avgTotalMins)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="rounded-3xl bg-white p-4 border border-gray-200/80 shadow-sm">
                    <p className="text-xs font-black text-gray-800 mb-2">
                      📚 책벌레 분석 ({Number(selectedDate.slice(5, 7))}월 누계)
                    </p>
                    <table className="w-full text-xs text-center border-collapse">
                      <thead>
                        <tr className="bg-[#FAF7F2] text-gray-500">
                          <th className="py-1.5 rounded-l-lg">구분</th>
                          <th className="py-1.5">당일</th>
                          <th className="py-1.5 rounded-r-lg">월 누계</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 font-bold">
                        <tr>
                          <td className="py-1.5 text-gray-600">한글책</td>
                          <td className="py-1.5">
                            {dayData.koBookPages}쪽 ({dayData.koBookCount}권)
                          </td>
                          <td className="py-1.5 text-gray-500">
                            {mtdStats.koPages.toLocaleString()}쪽 ({mtdStats.koCount}권)
                          </td>
                        </tr>
                        <tr>
                          <td className="py-1.5 text-gray-600">영어책</td>
                          <td className="py-1.5">
                            {dayData.enBookPages}쪽 ({dayData.enBookCount}권)
                          </td>
                          <td className="py-1.5 text-gray-500">
                            {mtdStats.enPages.toLocaleString()}쪽 ({mtdStats.enCount}권)
                          </td>
                        </tr>
                        <tr className="bg-amber-50/60">
                          <td className="py-1.5 text-[#3A3835]">한:영 비율</td>
                          <td className="py-1.5 text-[#E07A5F]">
                            {ratioText(dayData.koBookPages, dayData.enBookPages)}
                          </td>
                          <td className="py-1.5 text-[#3A3835]">
                            {ratioText(mtdStats.koPages, mtdStats.enPages)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Daily Note Detail */}
                <div className="rounded-3xl bg-white p-4 border border-gray-200/80 shadow-sm space-y-3">
                  <div className="rounded-xl bg-[#E07A5F] text-white px-3.5 py-2 text-xs font-black text-center">
                    {selectedDate} 학습노트 상세
                  </div>

                  {dayData.reading.length === 0 && dayData.study.length === 0 ? (
                    <p className="text-xs text-gray-400 text-center py-5">
                      이 날짜에 입력된 기록이 없습니다.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {dayData.reading.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-xs font-black text-[#3A3835]">
                            📖 독서 · 듣기
                          </p>
                          {dayData.reading.map((l) => (
                            <div
                              key={l.id}
                              className="flex items-center justify-between rounded-xl bg-[#FAF7F2] px-3 py-2 text-xs"
                            >
                              <div className="min-w-0 pr-2">
                                <span className="inline-block text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-[#3A3835] text-white mr-1.5">
                                  {
                                    INPUT_CATEGORIES.find((c) => c.id === l.log_type)
                                      ?.label
                                  }
                                </span>
                                <span className="font-bold text-gray-900">
                                  {l.books?.title}
                                </span>
                              </div>
                              <span className="text-gray-500 font-bold shrink-0">
                                {l.pages_read > 0 ? `${l.pages_read}쪽` : ""}
                                {l.duration_minutes > 0
                                  ? ` ${l.duration_minutes}분`
                                  : ""}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {dayData.study.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-xs font-black text-[#3A3835]">
                            ✏️ 공부 기록
                          </p>
                          {dayData.study.map((s) => (
                            <div
                              key={s.id}
                              className="flex items-center justify-between rounded-xl bg-[#FAF7F2] px-3 py-2 text-xs"
                            >
                              <span className="font-bold text-gray-800">
                                {s.subject}
                              </span>
                              <span className="font-black text-[#3A3835]">
                                {formatKoHM(s.minutes)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {pfView === "monthly" && (
              <div className="rounded-3xl bg-white p-4 border border-gray-200/80 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-[#E07A5F] text-white px-3 py-1 text-xs font-black">
                    {calMonth}월 실천 진행률
                  </span>
                  <span className="text-xs font-black">
                    {calYear}년 {calMonth}월
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-2 pt-4 pb-2 items-end h-52">
                  {monthlyProgress.items.map((it) => {
                    const doneH = Math.round(
                      (it.done / monthlyProgress.totalDays) * 125
                    );
                    const missH = Math.round(
                      (it.missed / monthlyProgress.totalDays) * 125
                    );
                    return (
                      <div
                        key={it.key}
                        className="flex flex-col items-center justify-end h-full"
                      >
                        <span className="text-[10px] font-black text-[#E07A5F] mb-1">
                          {it.pct}%
                        </span>
                        <div className="flex items-end gap-1 h-[130px]">
                          <div className="flex flex-col items-center">
                            <span className="text-[10px] font-bold text-gray-800">
                              {it.done}
                            </span>
                            <div
                              className="w-4 rounded-t bg-[#E07A5F]"
                              style={{ height: `${Math.max(4, doneH)}px` }}
                            />
                          </div>
                          <div className="flex flex-col items-center">
                            <span className="text-[10px] font-bold text-gray-400">
                              {it.missed}
                            </span>
                            <div
                              className="w-4 rounded-t bg-gray-200"
                              style={{ height: `${Math.max(4, missH)}px` }}
                            />
                          </div>
                        </div>
                        <span className="text-[10px] font-bold text-gray-700 mt-2">
                          {it.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {(pfView === "yearly_total" || pfView === "daily_avg") && (
              <div className="rounded-3xl bg-white p-4 border border-gray-200/80 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-[#3A3835]">
                    {pfView === "yearly_total"
                      ? "연간 총시간"
                      : "일 평균시간 (기록일 기준)"}
                  </h4>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAcYear((y) => y - 1)}
                      className="p-1"
                    >
                      <ChevronLeft size={15} />
                    </button>
                    <span className="text-xs font-black">
                      {acYear}.03 ~ {acYear + 1}.02
                    </span>
                    <button
                      type="button"
                      onClick={() => setAcYear((y) => y + 1)}
                      className="p-1"
                    >
                      <ChevronRight size={15} />
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-[11px] border-collapse min-w-[680px]">
                    <thead>
                      <tr className="bg-[#FAF7F2] text-gray-600 border-b border-gray-200">
                        <th className="py-2 px-2 text-left sticky left-0 bg-[#FAF7F2]">
                          구분
                        </th>
                        {acMonths.map((m) => (
                          <th key={m.key} className="py-2 px-1 text-center">
                            {m.label}
                          </th>
                        ))}
                        <th className="py-2 px-2 text-center bg-amber-50 font-black">
                          {pfView === "yearly_total" ? "누계" : "평균"}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {[
                        { key: "extensive", label: "흘려듣기" },
                        { key: "intensive", label: "집중듣기" },
                        { key: "en_book", label: "영어책" },
                        { key: "vocab", label: "보카" },
                        { key: "en_sub", label: "영어 소계", hi: "amber" },
                        { key: "ko_book", label: "한글책" },
                        { key: "math", label: "수학" },
                        { key: "drill", label: "연산" },
                        { key: "math_sub", label: "수학 소계", hi: "amber" },
                        { key: "writing", label: "글쓰기" },
                        { key: "social", label: "사회" },
                        { key: "science", label: "과학" },
                        { key: "reading_comp", label: "독해" },
                        { key: "homework", label: "숙제" },
                        { key: "etc", label: "기타" },
                        { key: "total", label: "총시간", hi: "dark" },
                      ].map((row) => (
                        <tr
                          key={row.key}
                          className={
                            row.hi === "dark"
                              ? "bg-[#3A3835] text-white font-black"
                              : row.hi === "amber"
                              ? "bg-amber-50 font-black text-[#3A3835]"
                              : "text-gray-700"
                          }
                        >
                          <td
                            className={`py-1.5 px-2 sticky left-0 font-bold ${
                              row.hi === "dark"
                                ? "bg-[#3A3835]"
                                : row.hi === "amber"
                                ? "bg-amber-50"
                                : "bg-white"
                            }`}
                          >
                            {row.label}
                          </td>
                          {acMonths.map((m) => {
                            const b = yearlyTable.buckets[m.key];
                            const val =
                              pfView === "yearly_total"
                                ? b[row.key]
                                : b.days > 0
                                ? Math.round(b[row.key] / b.days)
                                : 0;
                            return (
                              <td
                                key={m.key}
                                className="py-1.5 px-1 text-center whitespace-nowrap"
                              >
                                {formatHM(val)}
                              </td>
                            );
                          })}
                          <td className="py-1.5 px-2 text-center whitespace-nowrap font-black">
                            {formatHM(
                              pfView === "yearly_total"
                                ? yearlyTable.sumRow[row.key]
                                : yearlyTable.sumRow.days > 0
                                ? Math.round(
                                    yearlyTable.sumRow[row.key] /
                                      yearlyTable.sumRow.days
                                  )
                                : 0
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {pfView === "graph" && (
              <div className="rounded-3xl bg-white p-4 border border-gray-200/80 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-black text-gray-800">
                    전체 영역 월별 추이 (일 평균)
                  </p>
                  <div className="flex gap-2 text-[10px] font-bold text-gray-500">
                    <span className="flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500" /> 영어
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> 수학
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" /> 그 외
                    </span>
                  </div>
                </div>
                {(() => {
                  const data = acMonths.map((m) => {
                    const b = yearlyTable.buckets[m.key];
                    const d = Math.max(1, b.days);
                    const en = b.days ? b.en_sub / d : 0;
                    const math = b.days ? b.math_sub / d : 0;
                    const other = b.days
                      ? Math.max(0, b.total - b.en_sub - b.math_sub) / d
                      : 0;
                    return {
                      label: m.label,
                      en,
                      math,
                      other,
                      sum: en + math + other,
                    };
                  });
                  const max = Math.max(60, ...data.map((x) => x.sum));
                  return (
                    <div className="flex items-end gap-1.5 h-36 pt-3">
                      {data.map((d) => (
                        <div
                          key={d.label}
                          className="flex-1 flex flex-col items-center justify-end h-full"
                        >
                          <div className="w-full max-w-[20px] flex flex-col justify-end rounded-t overflow-hidden bg-gray-100">
                            {d.other > 0 && (
                              <div
                                className="w-full bg-amber-400"
                                style={{
                                  height: `${Math.max(2, (d.other / max) * 105)}px`,
                                }}
                              />
                            )}
                            {d.math > 0 && (
                              <div
                                className="w-full bg-emerald-500"
                                style={{
                                  height: `${Math.max(2, (d.math / max) * 105)}px`,
                                }}
                              />
                            )}
                            {d.en > 0 && (
                              <div
                                className="w-full bg-indigo-500"
                                style={{
                                  height: `${Math.max(2, (d.en / max) * 105)}px`,
                                }}
                              />
                            )}
                          </div>
                          <span className="text-[10px] font-bold text-gray-500 mt-1">
                            {d.label}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            )}

            {pfView === "book_list" && (
              <div className="rounded-3xl bg-white p-4 border border-gray-200/80 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-[#3A3835]">
                    📚 완독 포트폴리오
                  </h4>
                  <div className="flex gap-1">
                    {[
                      { id: "all", label: "전체" },
                      { id: "ko_book", label: "한글책" },
                      { id: "en_book", label: "영어·집듣" },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setPfBookFilter(f.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                          pfBookFilter === f.id
                            ? "bg-[#3A3835] text-white"
                            : "bg-[#FAF7F2] text-gray-600"
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
                {(() => {
                  const completed = profileLogs.filter((l) => {
                    if (l.status !== "completed" || l.log_type === "extensive")
                      return false;
                    if (pfBookFilter === "ko_book") return l.log_type === "ko_book";
                    if (pfBookFilter === "en_book")
                      return l.log_type === "en_book" || l.log_type === "intensive";
                    return true;
                  });
                  if (completed.length === 0) {
                    return (
                      <p className="text-xs text-gray-400 text-center py-6">
                        완독 기록이 없습니다.
                      </p>
                    );
                  }
                  return (
                    <div className="divide-y divide-gray-100">
                      {completed.map((l) => (
                        <div
                          key={l.id}
                          className="py-2.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-gray-900 truncate">
                              {l.books?.title}
                            </p>
                            <p className="text-[11px] text-gray-500">
                              {l.logged_date} · {l.books?.author || "저자 미입력"}{" "}
                              {l.pages_read > 0 ? `· ${l.pages_read}쪽` : ""}
                            </p>
                          </div>
                          <StarRating
                            value={Number(l.rating || 0)}
                            readonly
                            size={12}
                          />
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 3: 통계 ==================== */}
        {mainTab === "stats" && (
          <div className="space-y-4">
            <div className="rounded-3xl bg-white p-4 shadow-sm border border-gray-200/70 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold text-gray-900">
                    📊 {avgPeriod === "week" ? "이번 주" : "이번 달"} 하루 평균
                  </h3>
                  <p className="text-[11px] text-gray-400 mt-0.5">
                    {avgPeriod === "week" ? "월요일" : "1일"}부터 오늘까지{" "}
                    {avgSummary.elapsedDays}일 기준
                  </p>
                </div>
                <div className="flex bg-gray-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setAvgPeriod("week")}
                    className={`px-3 py-1 rounded-lg text-xs font-bold ${
                      avgPeriod === "week"
                        ? "bg-[#3A3835] text-white"
                        : "text-gray-500"
                    }`}
                  >
                    이번 주
                  </button>
                  <button
                    type="button"
                    onClick={() => setAvgPeriod("month")}
                    className={`px-3 py-1 rounded-lg text-xs font-bold ${
                      avgPeriod === "month"
                        ? "bg-[#3A3835] text-white"
                        : "text-gray-500"
                    }`}
                  >
                    이번 달
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-2xl bg-[#FAF7F2] border border-gray-200/70 px-3.5 py-2.5 flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-600">
                    📐 수학·연산
                  </span>
                  <span className="text-sm font-black text-[#3A3835]">
                    {avgSummary.mathAvg}분
                  </span>
                </div>
                <div className="rounded-2xl bg-[#FAF7F2] border border-gray-200/70 px-3.5 py-2.5 flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-600">
                    🎧 집중듣기
                  </span>
                  <span className="text-sm font-black text-[#3A3835]">
                    {avgSummary.intensiveAvg}분
                  </span>
                </div>
                <div className="rounded-2xl bg-[#FAF7F2] border border-gray-200/70 px-3.5 py-2.5 flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-600">🇰🇷 한글책</span>
                  <span className="text-sm font-black text-[#3A3835]">
                    {avgSummary.koAvg.toLocaleString()}쪽
                  </span>
                </div>
                <div className="rounded-2xl bg-[#FAF7F2] border border-gray-200/70 px-3.5 py-2.5 flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-600">🇺🇸 영어책</span>
                  <span className="text-sm font-black text-[#3A3835]">
                    {avgSummary.enAvg.toLocaleString()}쪽
                  </span>
                </div>
              </div>
            </div>

            {/* Yearly Book Tower */}
            <div className="rounded-2xl bg-gradient-to-r from-[#3A3835] to-[#524F4A] text-white px-4 py-3.5 shadow-sm flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-amber-200 flex items-center gap-1">
                  <Ruler size={12} /> {yearlyTower.curYear}년 쌓은 책 높이
                </p>
                <p className="text-xs text-gray-200 mt-0.5 truncate">
                  {yearlyTower.comment}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-lg font-black text-amber-300 leading-none">
                  {yearlyTower.heightCm}cm
                </p>
                <p className="text-[10px] text-gray-300 mt-1">
                  {yearlyTower.count}권 · {yearlyTower.pages.toLocaleString()}쪽
                </p>
              </div>
            </div>

            {/* Study Subject Breakdown */}
            <div className="rounded-3xl bg-white p-4 shadow-sm border border-gray-200/70 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-gray-900">
                  ✏️ 이번 달 과목별 공부 누적 ({calMonth}월)
                </h3>
                <span className="text-xs font-black text-[#E07A5F]">
                  총 {formatKoHM(studySubjectBreakdown.total)}
                </span>
              </div>
              {studySubjectBreakdown.list.length === 0 ? (
                <p className="text-xs text-gray-400 py-2">
                  이번 달 공부 기록이 아직 없습니다.
                </p>
              ) : (
                <div className="space-y-2">
                  {studySubjectBreakdown.list.map((it) => (
                    <div key={it.subj} className="space-y-1">
                      <div className="flex justify-between text-xs font-bold">
                        <span className="text-gray-700">{it.subj}</span>
                        <span className="text-[#3A3835]">
                          {formatKoHM(it.mins)} ({it.pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                        <div
                          className="h-full bg-emerald-600 rounded-full"
                          style={{ width: `${Math.max(4, it.pct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Active Challenges */}
            {profileChallenges.length > 0 && (
              <div className="rounded-3xl bg-white p-4 shadow-sm border border-gray-200/70 space-y-3">
                <div className="flex items-center gap-1.5 text-sm font-extrabold text-gray-900">
                  <Trophy size={16} className="text-amber-500" />
                  <span>{activeProfile.name}의 도전 목표 현황</span>
                </div>
                <div className="space-y-2.5">
                  {profileChallenges.map((ch) => {
                    const val = calcChallengeProgress(ch);
                    const pct = Math.min(
                      100,
                      Math.round((val / Math.max(1, ch.target_value)) * 100)
                    );
                    const unit = ch.target_type === "pages" ? "쪽" : "권";
                    const isEn = ch.language === "en";
                    return (
                      <div key={ch.id}>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="font-bold text-gray-700 truncate pr-2">
                            {pct >= 100 ? "🏆 " : ""}
                            {ch.title}
                          </span>
                          <span
                            className={`font-bold shrink-0 ${
                              isEn ? "text-[#E07A5F]" : "text-[#3A3835]"
                            }`}
                          >
                            {val.toLocaleString()} /{" "}
                            {ch.target_value.toLocaleString()}
                            {unit} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                          <div
                            className={`h-full ${
                              isEn ? "bg-[#E07A5F]" : "bg-[#3A3835]"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Ko vs En Ratio */}
            <div className="rounded-3xl bg-white p-4 shadow-sm border border-gray-200/70 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-gray-900">
                  한글책 vs 영어책(집듣 포함) 비율
                </h3>
                <span className="text-[11px] text-gray-400">쪽수 기준</span>
              </div>
              <div className="h-4 w-full rounded-full overflow-hidden flex bg-gray-100">
                <div
                  className="bg-[#3A3835]"
                  style={{ width: `${ratioStats.koPct}%` }}
                />
                <div
                  className="bg-[#E07A5F]"
                  style={{ width: `${ratioStats.enPct}%` }}
                />
              </div>
              <div className="flex justify-between text-xs">
                <span>
                  <strong className="text-[#3A3835]">
                    한글책 {ratioStats.koPct}%
                  </strong>{" "}
                  ({ratioStats.koPages.toLocaleString()}쪽)
                </span>
                <span>
                  <strong className="text-[#E07A5F]">
                    영어책 {ratioStats.enPct}%
                  </strong>{" "}
                  ({ratioStats.enPages.toLocaleString()}쪽)
                </span>
              </div>
            </div>

            {/* Monthly / Yearly Bar Chart */}
            <div className="rounded-3xl bg-white p-4 shadow-sm border border-gray-200/70 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex bg-gray-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setPeriodMode("monthly")}
                    className={`px-3 py-1 rounded-lg text-xs font-bold ${
                      periodMode === "monthly"
                        ? "bg-white text-gray-900 shadow-sm"
                        : "text-gray-500"
                    }`}
                  >
                    월별
                  </button>
                  <button
                    type="button"
                    onClick={() => setPeriodMode("yearly")}
                    className={`px-3 py-1 rounded-lg text-xs font-bold ${
                      periodMode === "yearly"
                        ? "bg-white text-gray-900 shadow-sm"
                        : "text-gray-500"
                    }`}
                  >
                    연도별
                  </button>
                </div>
                <div className="flex bg-gray-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setMetricMode("pages")}
                    className={`px-3 py-1 rounded-lg text-xs font-bold ${
                      metricMode === "pages"
                        ? "bg-[#3A3835] text-white"
                        : "text-gray-500"
                    }`}
                  >
                    쪽수
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetricMode("count")}
                    className={`px-3 py-1 rounded-lg text-xs font-bold ${
                      metricMode === "count"
                        ? "bg-[#3A3835] text-white"
                        : "text-gray-500"
                    }`}
                  >
                    권수
                  </button>
                </div>
              </div>

              {(() => {
                const maxVal = Math.max(
                  1,
                  ...statsChartData.map((d) => d.ko + d.en)
                );
                return (
                  <div className="flex items-end gap-1.5 h-36 pt-3">
                    {statsChartData.map((d) => {
                      const total = d.ko + d.en;
                      const koH = Math.round((d.ko / maxVal) * 95);
                      const enH = Math.round((d.en / maxVal) * 95);
                      return (
                        <div
                          key={d.key}
                          className="flex-1 flex flex-col items-center justify-end h-full"
                        >
                          <span className="text-[9px] font-bold text-gray-500 mb-0.5">
                            {total > 0 ? total.toLocaleString() : ""}
                          </span>
                          <div className="w-4 sm:w-5 flex flex-col justify-end rounded-t overflow-hidden bg-gray-100">
                            {d.en > 0 && (
                              <div
                                className="w-full bg-[#E07A5F]"
                                style={{ height: `${Math.max(3, enH)}px` }}
                              />
                            )}
                            {d.ko > 0 && (
                              <div
                                className="w-full bg-[#3A3835]"
                                style={{ height: `${Math.max(3, koH)}px` }}
                              />
                            )}
                          </div>
                          <span className="mt-1 text-[10px] font-semibold text-gray-600">
                            {d.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* ==================== TAB 4: 도서관 (대출 중 전용) ==================== */}
        {mainTab === "library" && (
          <div className="space-y-3.5">
            {/* Library Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedLibrary("all")}
                className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border ${
                  selectedLibrary === "all"
                    ? "bg-[#3A3835] text-white border-[#3A3835]"
                    : "bg-white text-gray-600 border-gray-200"
                }`}
              >
                전체 도서관 ({loans.filter((l) => !l.is_returned).length})
              </button>
              {libraries.map((lib) => {
                const cnt = loans.filter(
                  (l) => !l.is_returned && l.library_name === lib.name
                ).length;
                return (
                  <button
                    key={lib.name}
                    type="button"
                    onClick={() => setSelectedLibrary(lib.name)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border ${
                      selectedLibrary === lib.name
                        ? "bg-[#3A3835] text-white border-[#3A3835]"
                        : "bg-white text-gray-600 border-gray-200"
                    }`}
                  >
                    {lib.name} {cnt > 0 ? `(${cnt})` : ""}
                  </button>
                );
              })}
            </div>

            {/* Child Owner Filter Pills */}
            {profiles.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => setOwnerFilter("all")}
                  className={`px-3 py-1 rounded-full text-xs font-bold border ${
                    ownerFilter === "all"
                      ? "bg-gray-800 text-white border-gray-800"
                      : "bg-white text-gray-600 border-gray-200"
                  }`}
                >
                  전체 자녀
                </button>
                {profiles.map((p, idx) => {
                  const pal = PROFILE_PALETTE[idx % PROFILE_PALETTE.length];
                  const active = ownerFilter === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setOwnerFilter(p.id)}
                      style={
                        active
                          ? {
                              backgroundColor: pal.color,
                              borderColor: pal.color,
                              color: "#FFF",
                            }
                          : {
                              backgroundColor: pal.bg,
                              borderColor: pal.border,
                              color: pal.color,
                            }
                      }
                      className="px-3 py-1 rounded-full text-xs font-bold border"
                    >
                      {p.name}
                    </button>
                  );
                })}
              </div>
            )}

            {notifPermission === "default" && (
              <button
                type="button"
                onClick={handleRequestNotif}
                className="w-full flex items-center justify-center gap-1.5 rounded-2xl bg-amber-50 border border-amber-200/80 px-3.5 py-2.5 text-xs font-bold text-amber-800"
              >
                <Bell size={14} /> 반납 전날 알림 켜기 (또는 각 도서 [전날알람]으로 폰 달력 등록)
              </button>
            )}

            {/* Loan / Return Barcode Scan Buttons */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  unlockAudio();
                  sessionScannedRef.current = new Set();
                  setLibScanMediaType("book");
                  setLibScanStatus(null);
                  setLibScanMode("loan");
                }}
                className="flex items-center justify-center gap-2 rounded-2xl bg-[#3A3835] py-3 text-xs font-bold text-white shadow-sm active:scale-95 transition"
              >
                <ScanBarcode size={16} /> 대출 바코드 스캔
              </button>
              <button
                type="button"
                onClick={() => {
                  unlockAudio();
                  setLibScanMediaType("book");
                  setLibScanStatus(null);
                  setLibScanMode("return");
                }}
                className="flex items-center justify-center gap-2 rounded-2xl bg-[#E07A5F] py-3 text-xs font-bold text-white shadow-sm active:scale-95 transition"
              >
                <RotateCcw size={16} /> 반납 바코드 체크
              </button>
            </div>

            {/* Active Loans List */}
            {activeLoans.length === 0 ? (
              <div className="rounded-2xl bg-white p-8 text-center border border-gray-200/70">
                <p className="text-sm text-gray-500">
                  현재 대출 중인 책이 없습니다.
                </p>
                <p className="text-xs text-gray-400 mt-1">
                  [대출 바코드 스캔]을 눌러 도서관에서 빌린 책을 등록해 보세요!
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {activeLoans.map((loan) => {
                  const due = getLoanDueInfo(loan, todayYmd);
                  const pIdx = Math.max(
                    0,
                    profiles.findIndex((p) => p.id === loan.owner_profile_id)
                  );
                  const ownerObj = profiles[pIdx] || profiles[0];
                  const pal = PROFILE_PALETTE[pIdx % PROFILE_PALETTE.length];

                  return (
                    <div
                      key={loan.id}
                      className="rounded-2xl bg-white p-3.5 border border-gray-200/80 shadow-sm space-y-2.5"
                    >
                      <div className="flex items-center flex-wrap gap-1.5">
                        <span className="text-[10px] font-bold text-gray-600 bg-gray-100 px-2 py-0.5 rounded-md">
                          {loan.library_name}
                        </span>
                        {due && (
                          <button
                            type="button"
                            onClick={() => setEditingDueLoan(loan)}
                            className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-md ${due.className}`}
                          >
                            <Calendar size={10} /> {due.label}
                          </button>
                        )}
                        {profiles.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextIdx = (pIdx + 1) % profiles.length;
                              setLoans((prev) =>
                                prev.map((x) =>
                                  x.id === loan.id
                                    ? {
                                        ...x,
                                        owner_profile_id: profiles[nextIdx].id,
                                      }
                                    : x
                                )
                              );
                            }}
                            style={{
                              backgroundColor: pal.bg,
                              borderColor: pal.border,
                              color: pal.color,
                            }}
                            className="ml-auto inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[11px] font-bold"
                          >
                            {ownerObj.name} <ChevronDown size={10} />
                          </button>
                        )}
                      </div>

                      <div>
                        <p className="text-sm font-bold text-gray-900 leading-snug">
                          {loan.title}
                        </p>
                        <p className="text-[11px] text-gray-500 mt-0.5">
                          {loan.author ? `${loan.author} · ` : ""}
                          {loan.pages > 0 ? `${loan.pages}쪽 · ` : ""}
                          반납기한 {due?.dueDateStr}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 pt-1.5 border-t border-gray-100">
                        <button
                          type="button"
                          onClick={() => handleSendLoanToInput(loan)}
                          className="flex-1 flex items-center justify-center gap-1 rounded-xl bg-[#FAF7F2] hover:bg-amber-50 border border-gray-200/80 py-2 text-xs font-extrabold text-[#3A3835]"
                        >
                          <BookOpen size={13} /> 독서입력
                        </button>
                        <button
                          type="button"
                          onClick={() => setAlarmModalLoan(loan)}
                          className="flex-1 flex items-center justify-center gap-1 rounded-xl bg-amber-50 hover:bg-amber-100 py-2 text-xs font-bold text-amber-900"
                        >
                          <Bell size={13} /> 전날알람
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLoans((prev) =>
                              prev.map((x) =>
                                x.id === loan.id
                                  ? {
                                      ...x,
                                      is_returned: true,
                                      returned_at: new Date().toISOString(),
                                    }
                                  : x
                              )
                            );
                            playDiriringSound();
                            showToast(`✅ [${loan.title}] 반납 완료!`);
                          }}
                          className="flex-1 flex items-center justify-center gap-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 py-2 text-xs font-bold text-emerald-700"
                        >
                          <CheckCircle2 size={13} /> 반납
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setLoans((prev) =>
                              prev.filter((x) => x.id !== loan.id)
                            )
                          }
                          className="p-2 text-gray-300 hover:text-red-500"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {returnedLoans.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowReturned((v) => !v)}
                  className="text-xs font-bold text-gray-500 underline"
                >
                  {showReturned
                    ? "반납 완료 목록 숨기기"
                    : `최근 반납 완료된 책 보기 (${returnedLoans.length}권)`}
                </button>
                {showReturned && (
                  <div className="mt-2 space-y-1.5">
                    {returnedLoans.map((loan) => (
                      <div
                        key={loan.id}
                        className="flex items-center justify-between rounded-xl bg-white/70 px-3 py-2 text-xs text-gray-500 border border-gray-200/60"
                      >
                        <span className="truncate pr-2">{loan.title}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleSendLoanToInput(loan)}
                            className="rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900"
                          >
                            독서입력
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setLoans((prev) =>
                                prev.map((x) =>
                                  x.id === loan.id
                                    ? { ...x, is_returned: false }
                                    : x
                                )
                              )
                            }
                            className="rounded-md bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-600"
                          >
                            반납취소
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* ================= BARCODE SCANNERS ================= */}
      {/* 1) InputTab Single Barcode Scanner */}
      <BarcodeScanner
        isOpen={inputScannerOpen}
        onClose={() => setInputScannerOpen(false)}
        onScan={handleInputBarcodeScanned}
        continuous={false}
        title="책 바코드 스캔 (독서 입력)"
        subtitle="뒷면 ISBN(978/979) 바코드를 빨간 선에 맞춰주세요"
      />

      {inputScanPicker && (
        <div
          onClick={() => setInputScanPicker(null)}
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FAF7F2] max-h-[80vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-4 bg-white border-b border-gray-200">
              <h4 className="text-sm font-black text-gray-900">
                검색 결과에서 책 선택 ({inputScanPicker.items.length}건)
              </h4>
              <button
                type="button"
                onClick={() => setInputScanPicker(null)}
                className="p-1 text-gray-500"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-gray-100 bg-white">
              {inputScanPicker.items.map((b, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    applyPickedBookToForm(b);
                    setInputScanPicker(null);
                    playDiriringSound();
                    showToast(`📖 [${b.title}] 불러오기 완료!`);
                  }}
                  className="w-full text-left px-4 py-3 hover:bg-[#FAF7F2]"
                >
                  <p className="text-sm font-bold text-gray-900">{b.title}</p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {[b.author, b.publisher, b.pages > 0 ? `${b.pages}쪽` : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2) Library Continuous Barcode Scanner */}
      {libScanMode && (
        <div className="relative">
          <BarcodeScanner
            isOpen={Boolean(libScanMode)}
            paused={
              isLibScanBusy || Boolean(libScanAlert) || Boolean(libScanPicker)
            }
            pausedText={
              isLibScanBusy
                ? "책 정보 조회 중..."
                : libScanPicker
                ? "목록에서 책을 선택해 주세요"
                : "확인 필요"
            }
            onClose={() => {
              setLibScanMode(null);
              setLibScanMediaType("book");
              setLibScanStatus(null);
              setLibScanAlert(null);
              setLibScanPicker(null);
              setIsLibScanBusy(false);
            }}
            onScan={handleLibraryBarcodeScanned}
            continuous={true}
            showMediaToggle={true}
            mediaType={libScanMediaType}
            onMediaTypeChange={setLibScanMediaType}
            dvdButtonLabel={
              libScanMode === "loan"
                ? "DVD · 음원 대출 등록"
                : "DVD · 음원 반납 체크"
            }
            title={
              libScanMode === "loan"
                ? "대출 도서 연속 스캔"
                : "반납 도서 연속 체크"
            }
            subtitle={
              libScanMediaType === "dvd"
                ? "DVD나 음원 제목을 입력해 바로 등록하세요"
                : "뒷면 ISBN(978/979) 바코드를 빨간 선에 맞춰주세요"
            }
          />

          {libScanStatus && !libScanAlert && !libScanPicker && (
            <div
              className={`fixed top-20 left-1/2 -translate-x-1/2 z-[60] max-w-[90vw] truncate rounded-full px-4 py-2 text-xs font-bold text-white shadow-xl ${
                libScanStatus.type === "warning"
                  ? "bg-amber-600/95"
                  : libScanStatus.type === "info"
                  ? "bg-gray-900/90"
                  : "bg-emerald-700/95"
              }`}
            >
              {libScanStatus.text}
            </div>
          )}

          {libScanPicker && (
            <div
              onClick={() => setLibScanPicker(null)}
              className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FAF7F2] max-h-[80vh] flex flex-col overflow-hidden shadow-2xl"
              >
                <div className="flex items-center justify-between px-5 py-4 bg-white border-b border-gray-200">
                  <h4 className="text-sm font-black text-gray-900">
                    {libScanPicker.mode === "loan"
                      ? "대출할 책 선택"
                      : "반납할 책 선택"}
                  </h4>
                  <button
                    type="button"
                    onClick={() => setLibScanPicker(null)}
                    className="p-1 text-gray-500"
                  >
                    <X size={18} />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto divide-y divide-gray-100 bg-white">
                  {libScanPicker.items.map((cand, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        if (libScanPicker.mode === "return") {
                          setLoans((prev) =>
                            prev.map((l) =>
                              l.id === cand.id
                                ? {
                                    ...l,
                                    is_returned: true,
                                    returned_at: new Date().toISOString(),
                                  }
                                : l
                            )
                          );
                          playDiriringSound();
                          setLibScanPicker(null);
                          setLibScanStatus({
                            type: "success",
                            text: `반납 체크 완료! [${cand.title}]`,
                          });
                        } else {
                          registerNewLoanItem({
                            targetLib: libScanPicker.targetLib,
                            isbn: cand.isbn || "",
                            title: cand.title,
                            author: cand.author || "",
                            pages: cand.pages || 0,
                            cover_url: cand.cover_url || "",
                          });
                          playDiriringSound();
                          setLibScanPicker(null);
                          setLibScanStatus({
                            type: "success",
                            text: `대출 등록 완료! [${cand.title}]`,
                          });
                        }
                      }}
                      className="w-full text-left px-4 py-3.5 hover:bg-[#FAF7F2]"
                    >
                      <p className="text-sm font-bold text-gray-900">
                        {cand.title}
                      </p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {[
                          cand.author,
                          cand.publisher,
                          cand.pages > 0 ? `${cand.pages}쪽` : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {libScanAlert && (
            <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-5">
              <div className="w-full max-w-sm rounded-3xl bg-[#FAF7F2] p-5 shadow-2xl space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                    <AlertTriangle size={20} />
                  </div>
                  <div>
                    <h4 className="text-sm font-black text-gray-900">
                      {libScanAlert.kind === "loan_not_found"
                        ? "책 정보를 찾지 못했어요"
                        : "대출 목록에 없는 책이에요"}
                    </h4>
                    <p className="text-xs text-gray-600 mt-1">
                      {libScanAlert.isbn
                        ? `ISBN: ${libScanAlert.isbn}`
                        : `입력값: ${libScanAlert.queryLabel}`}
                    </p>
                  </div>
                </div>

                {libScanAlert.kind === "loan_not_found" ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!manualLoanTitle.trim()) return;
                      registerNewLoanItem({
                        targetLib: libScanAlert.targetLib,
                        isbn: libScanAlert.isbn || "",
                        title: manualLoanTitle.trim(),
                        author: "",
                        pages: 0,
                        cover_url: "",
                      });
                      playDiriringSound();
                      setLibScanAlert(null);
                      setManualLoanTitle("");
                      setLibScanStatus({
                        type: "success",
                        text: `직접 등록 완료!`,
                      });
                    }}
                    className="space-y-2.5"
                  >
                    <input
                      type="text"
                      value={manualLoanTitle}
                      onChange={(e) => setManualLoanTitle(e.target.value)}
                      placeholder="직접 등록할 책 제목 입력"
                      className="w-full rounded-xl bg-white px-3 py-2.5 text-xs border border-gray-200"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setLibScanAlert(null);
                          setManualLoanTitle("");
                        }}
                        className="rounded-xl bg-[#3A3835] py-3 text-xs font-bold text-white"
                      >
                        다시 스캔하기
                      </button>
                      <button
                        type="submit"
                        disabled={!manualLoanTitle.trim()}
                        className="rounded-xl bg-[#E07A5F] disabled:opacity-40 py-3 text-xs font-bold text-white"
                      >
                        제목으로 등록
                      </button>
                    </div>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setLibScanAlert(null)}
                    className="w-full rounded-xl bg-[#3A3835] py-3 text-xs font-bold text-white"
                  >
                    확인 (다시 스캔하기)
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= MODALS ================= */}
      {/* 1) Return Due Date Extension Modal */}
      {editingDueLoan && (
        <div
          onClick={() => setEditingDueLoan(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-3xl bg-[#FAF7F2] p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-black text-gray-900">반납 기한 변경</h4>
              <button
                type="button"
                onClick={() => setEditingDueLoan(null)}
                className="p-1 text-gray-400"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-gray-600 truncate">
              {editingDueLoan.title}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {[7, 14].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    const nextYmd = shiftDays(
                      editingDueLoan.return_due_date,
                      d
                    );
                    setLoans((prev) =>
                      prev.map((x) =>
                        x.id === editingDueLoan.id
                          ? { ...x, return_due_date: nextYmd }
                          : x
                      )
                    );
                    setEditingDueLoan(null);
                    showToast(`📅 반납기한이 +${d}일 연장되었어요.`);
                  }}
                  className="rounded-xl bg-white border border-gray-200 py-2 text-xs font-bold text-[#3A3835]"
                >
                  +{d}일 연장
                </button>
              ))}
            </div>
            <input
              type="date"
              value={editingDueLoan.return_due_date}
              onChange={(e) => {
                const val = e.target.value;
                if (!val) return;
                setLoans((prev) =>
                  prev.map((x) =>
                    x.id === editingDueLoan.id
                      ? { ...x, return_due_date: val }
                      : x
                  )
                );
                setEditingDueLoan(null);
                showToast("📅 반납기한이 변경되었어요.");
              }}
              className="w-full rounded-xl bg-white px-3 py-2 text-sm border border-gray-200"
            />
          </div>
        </div>
      )}

      {/* 2) Phone Calendar Alarm Modal */}
      {alarmModalLoan && (
        <div
          onClick={() => setAlarmModalLoan(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-3xl bg-[#FAF7F2] p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-black text-gray-900">
                🔔 반납 전날 폰 알람 등록
              </h4>
              <button
                type="button"
                onClick={() => setAlarmModalLoan(null)}
                className="p-1 text-gray-400"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-gray-600 leading-relaxed">
              아이폰 · 갤럭시 상관없이{" "}
              <strong>
                반납 전날({shiftDays(alarmModalLoan.return_due_date, -1)})
              </strong>{" "}
              오전 9시 알람을 폰 달력에 바로 추가합니다.
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => downloadIcsForLoan(alarmModalLoan)}
                className="w-full rounded-2xl bg-[#3A3835] py-3 text-xs font-black text-white"
              >
                📅 폰 기본 캘린더(.ics)에 알람 추가
              </button>
              <button
                type="button"
                onClick={() => openGoogleCalForLoan(alarmModalLoan)}
                className="w-full rounded-2xl bg-white border border-gray-200 py-3 text-xs font-black text-gray-800"
              >
                🗓️ 구글 캘린더로 알람 열기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3) In-App Quick User Guide & Home Screen Button Guide Modal */}
      {guideOpen && (
        <div
          onClick={() => setGuideOpen(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FAF7F2] p-5 max-h-[88vh] overflow-y-auto shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#3A3835] flex items-center gap-1.5">
                <Smartphone size={18} className="text-[#E07A5F]" />
                다독다독 사용설명서 &amp; 앱 버튼 만들기
              </h3>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="p-1.5 rounded-full bg-white text-gray-500"
              >
                <X size={18} />
              </button>
            </div>

            <div className="rounded-2xl bg-white p-4 border border-gray-200/80 space-y-2.5 text-xs leading-relaxed">
              <p className="font-black text-[#E07A5F] text-sm">
                📲 1. 스마트폰 바탕화면에 앱 버튼 만들기
              </p>
              <div className="rounded-xl bg-[#FAF7F2] p-3 space-y-1">
                <p className="font-extrabold text-gray-900">🍎 아이폰 (Safari 브라우저)</p>
                <p className="text-gray-600">
                  1) 카카오톡에서 링크를 열었다면 우측 하단 <strong>[···] → [다른 브라우저로 열기(Safari)]</strong>를 누릅니다.
                  <br />
                  2) Safari 하단 가운데 <strong>[공유 버튼(네모 위 화살표 ↑)]</strong> 터치
                  <br />
                  3) 아래로 내려 <strong>[홈 화면에 추가] → [추가]</strong>를 누르면 바탕화면에 <strong>다독다독</strong> 앱 아이콘이 생깁니다!
                </p>
              </div>
              <div className="rounded-xl bg-[#FAF7F2] p-3 space-y-1">
                <p className="font-extrabold text-gray-900">🤖 갤럭시 (크롬 / 삼성 인터넷)</p>
                <p className="text-gray-600">
                  1) 카톡 링크에서 우측 하단 <strong>[⋮] → [다른 브라우저로 열기]</strong>를 누릅니다.
                  <br />
                  2) 크롬 우측 상단 <strong>[⋮] → [홈 화면에 추가]</strong> (삼성 인터넷은 하단 <strong>[≡] → [현재 페이지 추가] → [홈 화면]</strong>)를 누르면 앱처럼 바로 실행됩니다!
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-white p-4 border border-gray-200/80 space-y-2 text-xs leading-relaxed">
              <p className="font-black text-[#3A3835] text-sm">
                ✨ 2. 핵심 기능 4가지 요약
              </p>
              <ul className="space-y-1.5 text-gray-700">
                <li>
                  • <strong>독서 입력:</strong> 책 뒷면 바코드를 찍거나 검색하면 표지와 쪽수가 자동 입력됩니다. (쪽수가 안 나오는 책은 <strong>[🔍 알라딘 쪽수 찾기]</strong> 터치 한 번으로 바로 확인!)
                </li>
                <li>
                  • <strong>초간단 학습 입력:</strong> [학습] 탭에서 <strong>과목(수학·연산 등) 선택 → 시간(1분~60분) 버튼 클릭 한 번</strong>이면 바로 기록됩니다.
                </li>
                <li>
                  • <strong>도서관 → 독서입력 연동:</strong> 도서관에서 빌려올 때 [대출 바코드 스캔]으로 연속 스캔해 두고, 다 읽었을 때 <strong>[독서입력]</strong> 버튼을 누르면 다시 바코드 찍을 필요 없이 바로 넘어갑니다.
                </li>
                <li>
                  • <strong>데이터 안전 보관:</strong> 회원가입 없이 내 스마트폰 내부에만 100% 안전하게 저장됩니다. 폰을 바꿀 때는 우측 상단 <strong>[설정 → 백업 저장]</strong>을 이용해 주세요.
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* 4) Settings Modal */}
      {settingsOpen && (
        <div
          onClick={() => setSettingsOpen(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FAF7F2] p-5 max-h-[85vh] overflow-y-auto shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#3A3835]">
                ⚙️ 다독다독 설정 · 백업
              </h3>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="p-1.5 rounded-full bg-white text-gray-500"
              >
                <X size={18} />
              </button>
            </div>

            {/* Child Management */}
            <div className="rounded-2xl bg-white p-4 border border-gray-200/80 space-y-2.5">
              <p className="text-xs font-black text-gray-800">
                👶 자녀 프로필 관리 (이름 클릭해 바로 수정 가능)
              </p>
              <div className="space-y-1.5">
                {profiles.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 bg-[#FAF7F2] rounded-xl px-3 py-2 text-xs font-bold"
                  >
                    <input
                      type="text"
                      value={p.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setProfiles((prev) =>
                          prev.map((x) =>
                            x.id === p.id ? { ...x, name: val } : x
                          )
                        );
                      }}
                      className="flex-1 bg-transparent font-bold text-gray-900 focus:outline-none"
                    />
                    {profiles.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = profiles.filter((x) => x.id !== p.id);
                          setProfiles(next);
                          if (activeProfileId === p.id)
                            setActiveProfileId(next[0].id);
                        }}
                        className="text-gray-400 hover:text-red-500"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newChildName.trim()) return;
                  const idx = profiles.length;
                  setProfiles((prev) => [
                    ...prev,
                    {
                      id: `c_${Date.now()}`,
                      name: newChildName.trim(),
                      color:
                        PROFILE_PALETTE[idx % PROFILE_PALETTE.length].color,
                    },
                  ]);
                  setNewChildName("");
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={newChildName}
                  onChange={(e) => setNewChildName(e.target.value)}
                  placeholder="둘째/셋째 자녀 추가"
                  className="flex-1 rounded-xl bg-[#FAF7F2] px-3 py-2 text-xs border border-gray-200"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-[#3A3835] px-3.5 py-2 text-xs font-bold text-white"
                >
                  추가
                </button>
              </form>
            </div>

            {/* Library Management */}
            <div className="rounded-2xl bg-white p-4 border border-gray-200/80 space-y-2.5">
              <p className="text-xs font-black text-gray-800">
                🏛️ 자주 가는 도서관 &amp; 기본 대출일수
              </p>
              <div className="space-y-1.5">
                {libraries.map((lib) => (
                  <div
                    key={lib.name}
                    className="flex items-center justify-between bg-[#FAF7F2] rounded-xl px-3 py-2 text-xs font-bold"
                  >
                    <span>
                      {lib.name} ({lib.loanDays}일)
                    </span>
                    {libraries.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setLibraries((prev) =>
                            prev.filter((x) => x.name !== lib.name)
                          )
                        }
                        className="text-gray-400 hover:text-red-500"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newLibName.trim()) return;
                  setLibraries((prev) => [
                    ...prev,
                    {
                      name: newLibName.trim(),
                      loanDays: Math.max(1, Number(newLibDays) || 14),
                    },
                  ]);
                  setNewLibName("");
                }}
                className="flex gap-1.5"
              >
                <input
                  type="text"
                  value={newLibName}
                  onChange={(e) => setNewLibName(e.target.value)}
                  placeholder="도서관 이름 (예: 수영구도서관)"
                  className="flex-1 rounded-xl bg-[#FAF7F2] px-3 py-2 text-xs border border-gray-200"
                />
                <input
                  type="number"
                  value={newLibDays}
                  onChange={(e) => setNewLibDays(e.target.value)}
                  className="w-14 rounded-xl bg-[#FAF7F2] px-2 py-2 text-xs text-center border border-gray-200"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-[#3A3835] px-3 py-2 text-xs font-bold text-white"
                >
                  추가
                </button>
              </form>
            </div>

            {/* Backup & Restore */}
            <div className="rounded-2xl bg-white p-4 border border-gray-200/80 space-y-2.5">
              <p className="text-xs font-black text-gray-800">
                💾 기기 내 데이터 백업 · 복원 (서버 무저장)
              </p>
              <p className="text-[11px] text-gray-500 leading-relaxed">
                모든 기록은 현재 스마트폰 내부에만 저장됩니다. 기기 변경 전 백업 파일을 저장해 두세요.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-[#3A3835] py-2.5 text-xs font-bold text-white"
                >
                  <Download size={14} /> 백업 저장(.json)
                </button>
                <label className="flex items-center justify-center gap-1.5 rounded-xl bg-[#FAF7F2] border border-gray-300 py-2.5 text-xs font-bold text-gray-800 cursor-pointer">
                  <Upload size={14} /> 백업 불러오기
                  <input
                    type="file"
                    accept=".json"
                    onChange={handleImportBackup}
                    className="hidden"
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={handleExportCsv}
                className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 py-2.5 text-xs font-bold text-emerald-800"
              >
                <FileSpreadsheet size={14} /> 전체 기록 엑셀(CSV) 내보내기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
