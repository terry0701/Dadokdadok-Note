import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function normalizeIsbnInput(raw) {
  const digits = String(raw || "").replace(/[^0-9Xx]/g, "");
  if (
    digits.length > 13 &&
    (digits.startsWith("978") || digits.startsWith("979"))
  ) {
    return digits.slice(0, 13);
  }
  return digits;
}

function cleanIsbn(raw) {
  if (!raw) return "";
  const parts = String(raw).trim().split(/\s+/);
  const isbn13 = parts.find((p) => p.replace(/[^0-9]/g, "").length === 13);
  if (isbn13) return isbn13.replace(/[^0-9]/g, "");
  return normalizeIsbnInput(parts[0]);
}

function isKoreanText(text) {
  return /[가-힣]/.test(text || "");
}

async function fetchKoreanBookPageByIsbn(isbn, signal) {
  if (!isbn || !/^(97889|97911)\d{8}$/.test(isbn)) return 0;
  try {
    const aladinUrl = `https://www.aladin.co.kr/search/wsearchresult.aspx?SearchTarget=Book&SearchWord=${encodeURIComponent(isbn)}`;
    const res = await fetch(aladinUrl, {
      signal,
      cache: "no-store",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
      },
    });
    if (res.ok) {
      const html = await res.text();
      const directMatch = html.match(/(\d{2,4})\s*쪽/);
      if (directMatch && Number(directMatch[1]) > 0) {
        return Number(directMatch[1]);
      }
      const itemMatch = html.match(/ItemId=(\d{5,12})/i);
      if (itemMatch && itemMatch[1]) {
        const detailRes = await fetch(
          `https://www.aladin.co.kr/shop/wproduct.aspx?ItemId=${itemMatch[1]}`,
          {
            signal,
            cache: "no-store",
            headers: {
              "User-Agent":
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
            },
          }
        );
        if (detailRes.ok) {
          const dHtml = await detailRes.text();
          const pMatch = dHtml.match(/(\d{2,4})\s*쪽/);
          if (pMatch && Number(pMatch[1]) > 0) {
            return Number(pMatch[1]);
          }
        }
      }
    }
  } catch {
    // ignore
  }
  return 0;
}

async function fetchPageCountByBook(book) {
  const isbn = book?.isbn || "";
  const title = (book?.title || "").trim();
  const author = (book?.author || "").split(",")[0]?.trim() || "";
  if (!isbn && !title) return 0;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    if (isbn) {
      const gRes = await fetch(
        `https://www.googleapis.com/books/v1/volumes?q=isbn:${encodeURIComponent(
          isbn
        )}&maxResults=3`,
        { signal: controller.signal, cache: "no-store" }
      );
      if (gRes.ok) {
        const gData = await gRes.json();
        const found = (gData.items || []).find(
          (it) => Number(it?.volumeInfo?.pageCount) > 0
        );
        if (found) return Number(found.volumeInfo.pageCount);
      }

      const [olRes, olSearchRes] = await Promise.all([
        fetch(
          `https://openlibrary.org/api/books?bibkeys=ISBN:${encodeURIComponent(
            isbn
          )}&format=json&jscmd=data`,
          { signal: controller.signal, cache: "no-store" }
        ).catch(() => null),
        fetch(
          `https://openlibrary.org/search.json?isbn=${encodeURIComponent(
            isbn
          )}&fields=number_of_pages_median&limit=2`,
          { signal: controller.signal, cache: "no-store" }
        ).catch(() => null),
      ]);

      if (olRes?.ok) {
        const olData = await olRes.json();
        const entry = olData[`ISBN:${isbn}`];
        if (Number(entry?.number_of_pages) > 0) {
          return Number(entry.number_of_pages);
        }
      }
      if (olSearchRes?.ok) {
        const sData = await olSearchRes.json();
        const med = Number(sData.docs?.[0]?.number_of_pages_median) || 0;
        if (med > 0) return med;
      }

      const koPages = await fetchKoreanBookPageByIsbn(isbn, controller.signal);
      if (koPages > 0) return koPages;
    }

    if (title) {
      const qStr = author ? `intitle:${title} inauthor:${author}` : `intitle:${title}`;
      const gTitleRes = await fetch(
        `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(
          qStr
        )}&maxResults=5`,
        { signal: controller.signal, cache: "no-store" }
      );
      if (gTitleRes.ok) {
        const gTitleData = await gTitleRes.json();
        const normTitle = title.toLowerCase().replace(/\s+/g, "");
        const matched = (gTitleData.items || []).find((it) => {
          const p = Number(it?.volumeInfo?.pageCount) || 0;
          if (p <= 0) return false;
          const itTitle = (it?.volumeInfo?.title || "")
            .toLowerCase()
            .replace(/\s+/g, "");
          return (
            itTitle.includes(normTitle.slice(0, 8)) ||
            normTitle.includes(itTitle.slice(0, 8))
          );
        });
        if (matched) return Number(matched.volumeInfo.pageCount);
      }
    }
  } catch {
    // ignore
  } finally {
    clearTimeout(timer);
  }
  return 0;
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim();
  const lang = searchParams.get("lang") || "all";
  const limitParam = Math.min(30, Math.max(5, Number(searchParams.get("limit")) || 10));

  if (!q) {
    return NextResponse.json({ results: [] });
  }

  const digitsOnly = q.replace(/[^0-9Xx]/g, "");
  const isIsbn = /^[0-9-\s]{10,20}$/.test(q) && digitsOnly.length >= 10;
  const cleanQuery = isIsbn ? normalizeIsbnInput(digitsOnly) : q;
  const results = [];
  const seenKeys = new Set();

  // 1. Kakao Book API
  const kakaoKey = process.env.KAKAO_REST_API_KEY;
  if (kakaoKey && (lang !== "en" || isIsbn)) {
    try {
      const target = isIsbn ? "&target=isbn" : "";
      const kakaoRes = await fetch(
        `https://dapi.kakao.com/v3/search/book?query=${encodeURIComponent(
          cleanQuery
        )}&size=${limitParam}${target}`,
        {
          headers: { Authorization: `KakaoAK ${kakaoKey}` },
          cache: "no-store",
        }
      );
      if (kakaoRes.ok) {
        const data = await kakaoRes.json();
        for (const doc of data.documents || []) {
          const isbn = cleanIsbn(doc.isbn);
          const key = isbn || doc.title;
          if (seenKeys.has(key)) continue;
          seenKeys.add(key);
          results.push({
            isbn: isbn || null,
            title: doc.title || "",
            author: (doc.authors || []).join(", "),
            publisher: doc.publisher || "",
            pages: 0,
            cover_url: doc.thumbnail || "",
            summary: doc.contents || "",
            language: isKoreanText(doc.title) ? "ko" : "en",
            source: "kakao",
          });
        }
      }
    } catch (e) {
      console.error("Kakao API error:", e);
    }
  }

  // 2. Google Books API
  if (lang !== "ko" || results.length === 0 || isIsbn) {
    try {
      const gQuery = isIsbn ? `isbn:${cleanQuery}` : cleanQuery;
      const gRes = await fetch(
        `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(
          gQuery
        )}&maxResults=${limitParam}`,
        { cache: "no-store" }
      );
      if (gRes.ok) {
        const data = await gRes.json();
        for (const item of data.items || []) {
          const info = item.volumeInfo || {};
          const ids = info.industryIdentifiers || [];
          const id13 = ids.find((i) => i.type === "ISBN_13")?.identifier;
          const id10 = ids.find((i) => i.type === "ISBN_10")?.identifier;
          const isbn = id13 || id10 || (isIsbn ? cleanQuery : "");
          const key = isbn || info.title;

          if (seenKeys.has(key)) {
            const existing = results.find((r) => (r.isbn || r.title) === key);
            if (existing) {
              if (!existing.pages && info.pageCount) existing.pages = info.pageCount;
              if (!existing.cover_url && info.imageLinks?.thumbnail) {
                existing.cover_url = info.imageLinks.thumbnail.replace("http://", "https://");
              }
            }
            continue;
          }
          seenKeys.add(key);

          const detectedLang =
            info.language === "ko" || isKoreanText(info.title) ? "ko" : "en";
          if (lang === "ko" && detectedLang !== "ko") continue;
          if (lang === "en" && detectedLang !== "en") continue;

          results.push({
            isbn: isbn || null,
            title: info.title || "",
            author: (info.authors || []).join(", "),
            publisher: info.publisher || "",
            pages: info.pageCount || 0,
            cover_url: (info.imageLinks?.thumbnail || "").replace("http://", "https://"),
            summary: info.description || "",
            language: detectedLang,
            source: "google",
          });
        }
      }
    } catch (e) {
      console.error("Google Books API error:", e);
    }
  }

  // 2-0. Open Library title search fallback
  if (!isIsbn && lang !== "ko" && results.length < 3) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      try {
        const olUrl = `https://openlibrary.org/search.json?q=${encodeURIComponent(
          cleanQuery
        )}&limit=${limitParam}&fields=title,author_name,publisher,isbn,cover_i,number_of_pages_median`;
        const olRes = await fetch(olUrl, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (olRes.ok) {
          const olData = await olRes.json();
          for (const doc of olData.docs || []) {
            const title = String(doc?.title || "").trim();
            if (!title) continue;
            const isbnList = Array.isArray(doc.isbn) ? doc.isbn : [];
            const isbn13 = isbnList.find((x) => String(x).replace(/[^0-9]/g, "").length === 13);
            const isbn = isbn13 ? String(isbn13).replace(/[^0-9]/g, "") : "";
            const key = isbn || title.toLowerCase();
            if (seenKeys.has(key)) continue;
            seenKeys.add(key);

            const detectedLang = isKoreanText(title) ? "ko" : "en";
            if (lang === "en" && detectedLang !== "en") continue;

            const coverId = doc.cover_i;
            results.push({
              isbn: isbn || null,
              title,
              author: (doc.author_name || []).slice(0, 2).join(", "),
              publisher: (doc.publisher || [])[0] || "",
              pages: Number(doc.number_of_pages_median) || 0,
              cover_url: coverId
                ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg`
                : "",
              summary: "",
              language: detectedLang,
              source: "openlibrary_title",
            });
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // ignore
    }
  }

  // 2-1. Open Library ISBN fallback
  if (isIsbn && results.length === 0) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        const olRes = await fetch(
          `https://openlibrary.org/api/books?bibkeys=ISBN:${encodeURIComponent(
            cleanQuery
          )}&format=json&jscmd=data`,
          { signal: controller.signal, cache: "no-store" }
        );
        if (olRes.ok) {
          const olData = await olRes.json();
          const entry = olData[`ISBN:${cleanQuery}`];
          if (entry?.title) {
            seenKeys.add(cleanQuery);
            results.push({
              isbn: cleanQuery,
              title: entry.title,
              author: (entry.authors || []).map((a) => a.name).filter(Boolean).join(", "),
              publisher: (entry.publishers || []).map((p) => p.name).filter(Boolean).join(", "),
              pages: Number(entry.number_of_pages) || 0,
              cover_url: entry.cover?.medium || entry.cover?.small || "",
              summary: "",
              language: isKoreanText(entry.title) ? "ko" : "en",
              source: "openlibrary",
            });
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // ignore
    }
  }

  // 2-2. Yes24 fallback (works even without Kakao API key)
  if (results.length === 0) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        const yRes = await fetch(
          `https://www.yes24.com/Product/Search?domain=ALL&query=${encodeURIComponent(cleanQuery)}`,
          {
            signal: controller.signal,
            cache: "no-store",
            headers: {
              "User-Agent":
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            },
          }
        );
        if (yRes.ok) {
          const html = await yRes.text();
          const itemBlocks = html.split(/class="itemUnit"/i).slice(1, 8);
          for (const block of itemBlocks) {
            const titleMatch = block.match(/class="gd_name"[^>]*>([^<]+)<\/a>/i);
            if (!titleMatch || !titleMatch[1]) continue;
            const title = titleMatch[1]
              .replace(/&amp;/g, "&")
              .replace(/&#39;/g, "'")
              .replace(/&quot;/g, '"')
              .replace(/\s+/g, " ")
              .trim();
            if (!title || seenKeys.has(title)) continue;
            seenKeys.add(title);
            const authorMatch = block.match(/class="authPub info_auth"[^>]*>[\s\S]*?<a[^>]*>([^<]+)<\/a>/i);
            const pubMatch = block.match(/class="authPub info_pub"[^>]*>[\s\S]*?<a[^>]*>([^<]+)<\/a>/i);
            const imgMatch = block.match(/data-original="([^"]+)"/i);
            results.push({
              isbn: isIsbn ? cleanQuery : null,
              title,
              author: authorMatch ? authorMatch[1].replace(/\s+/g, " ").trim() : "",
              publisher: pubMatch ? pubMatch[1].replace(/\s+/g, " ").trim() : "",
              pages: 0,
              cover_url: imgMatch ? imgMatch[1] : "",
              summary: "",
              language: isKoreanText(title) ? "ko" : "en",
              source: "yes24",
            });
            if (isIsbn) break;
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // ignore
    }
  }

  // 3. Enrich missing page counts for top 5 results
  const missingPages = results
    .filter((r) => !r.pages && (r.isbn || r.title))
    .slice(0, 5);
  if (missingPages.length > 0) {
    await Promise.all(
      missingPages.map(async (book) => {
        const p = await fetchPageCountByBook(book);
        if (p > 0) book.pages = p;
      })
    );
  }

  return NextResponse.json({ results });
}
