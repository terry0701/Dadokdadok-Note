"use client";

import { useEffect, useRef, useState } from "react";
import { X, Camera, Keyboard, ZoomIn, ZoomOut, Disc3, BookOpen } from "lucide-react";
import { unlockAllBarcodeAudio, triggerScanBeep, schedulePostCameraAudioWake } from "@/lib/barcodeSound";

function normalizeIsbn13(raw) {
  const digits = String(raw || "").replace(/[^0-9]/g, "");
  if (
    digits.length > 13 &&
    (digits.startsWith("978") || digits.startsWith("979"))
  ) {
    return digits.slice(0, 13);
  }
  return digits;
}

function isValidIsbn13(code) {
  if (!/^(978|979)\d{10}$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(code[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return check === Number(code[12]);
}

export default function BarcodeScanner({
  isOpen,
  onClose,
  onScan,
  continuous = false,
  paused = false,
  pausedText = "인식 일시 정지",
  title = "책 바코드 스캔",
  subtitle = "뒷면 ISBN(978/979) 바코드를 빨간 선에 맞춰주세요",
  showMediaToggle = false,
  mediaType = "book",
  onMediaTypeChange,
  dvdButtonLabel = "DVD · 음원 등록하기",
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const detectorRef = useRef(null);

  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);
  const pausedRef = useRef(paused);

  const lastAcceptedRef = useRef({ code: "", time: 0 });
  const candidateRef = useRef({ code: "", count: 0, time: 0 });
  const isDetectingRef = useRef(false);

  const [errorMsg, setErrorMsg] = useState("");
  const [manualCode, setManualCode] = useState("");
  const [isZoomed, setIsZoomed] = useState(true);
  const [statusText, setStatusText] = useState("카메라 준비 중...");

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const isEffectivelyPaused = paused || mediaType === "dvd";
    pausedRef.current = isEffectivelyPaused;
    if (isEffectivelyPaused) {
      candidateRef.current = { code: "", count: 0, time: 0 };
    }
  }, [paused, mediaType]);

  const stopCamera = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    isDetectingRef.current = false;
    candidateRef.current = { code: "", count: 0, time: 0 };
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }
    unlockAllBarcodeAudio(true);

    let cancelled = false;
    lastAcceptedRef.current = { code: "", time: 0 };
    candidateRef.current = { code: "", count: 0, time: 0 };

    const startScanner = async () => {
      setErrorMsg("");
      setStatusText("카메라 및 스캐너 준비 중...");

      try {
        if (!detectorRef.current) {
          let DetectorClass = null;
          try {
            const mod = await import("barcode-detector");
            DetectorClass = mod.BarcodeDetector || mod.default;
          } catch {
            // fallback to native if available
          }
          if (
            !DetectorClass &&
            typeof window !== "undefined" &&
            "BarcodeDetector" in window
          ) {
            DetectorClass = window.BarcodeDetector;
          }
          if (!DetectorClass) {
            throw new Error("스캐너 엔진을 불러오지 못했습니다.");
          }
          // ISBN-13은 EAN-13 규격만 사용 (도서관 등록번호 Code128/Code39 오인식 방지)
          detectorRef.current = new DetectorClass({
            formats: ["ean_13"],
          });
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;

        const track = stream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === "function") {
          const caps = track.getCapabilities();
          if (caps.zoom) {
            const targetZoom = Math.min(
              caps.zoom.max,
              Math.max(caps.zoom.min, 1.5)
            );
            try {
              await track.applyConstraints({
                advanced: [{ zoom: targetZoom }],
              });
            } catch {
              // ignore if hardware zoom constraint fails
            }
          }
        }

        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        schedulePostCameraAudioWake();
        setStatusText("ISBN(978/979) 바코드를 빨간 선에 맞춰주세요");

        const scanFrame = async () => {
          if (cancelled || !videoRef.current || !detectorRef.current) return;

          if (
            !pausedRef.current &&
            videoRef.current.readyState >= 2 &&
            !isDetectingRef.current
          ) {
            isDetectingRef.current = true;
            try {
              const barcodes = await detectorRef.current.detect(
                videoRef.current
              );
              if (barcodes && barcodes.length > 0) {
                const now = Date.now();
                // 978/979로 시작하고 체크섬이 정확한 ISBN-13만 통과
                const validCode = barcodes
                  .map((b) => normalizeIsbn13(b.rawValue))
                  .find((c) => isValidIsbn13(c));

                if (validCode) {
                  // 연속 스캔 시 직전 인식 후 1.8초 쿨다운 + 같은 책 3초 중복 방지
                  const sinceLast = now - lastAcceptedRef.current.time;
                  const isSameRecent =
                    lastAcceptedRef.current.code === validCode &&
                    sinceLast < 3500;
                  const isGlobalCooldown = continuous && sinceLast < 1800;

                  if (!isSameRecent && !isGlobalCooldown) {
                    // 같은 ISBN이 2프레임 연속 정확히 읽혀야 확정 (급한 오인식 방지)
                    if (
                      candidateRef.current.code === validCode &&
                      now - candidateRef.current.time < 700
                    ) {
                      candidateRef.current.count += 1;
                      candidateRef.current.time = now;
                    } else {
                      candidateRef.current = {
                        code: validCode,
                        count: 1,
                        time: now,
                      };
                    }

                    if (candidateRef.current.count >= 2) {
                      candidateRef.current = { code: "", count: 0, time: 0 };
                      lastAcceptedRef.current = { code: validCode, time: now };
                      triggerScanBeep();
                      if (navigator.vibrate) navigator.vibrate(60);
                      onScanRef.current?.(validCode);
                      if (!continuous) {
                        stopCamera();
                        onCloseRef.current?.();
                        return;
                      }
                    }
                  }
                }
              }
            } catch {
              // ignore single-frame decode errors
            } finally {
              isDetectingRef.current = false;
            }
          }

          rafRef.current = requestAnimationFrame(scanFrame);
        };

        rafRef.current = requestAnimationFrame(scanFrame);
      } catch (err) {
        console.error("Scanner error:", err);
        if (!cancelled) {
          setErrorMsg(
            "카메라를 열 수 없습니다. 아이폰 설정에서 Safari 카메라 권한을 허용했는지 확인해 주세요."
          );
        }
      }
    };

    startScanner();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [isOpen, continuous]);

  const toggleZoom = async () => {
    const nextZoomed = !isZoomed;
    setIsZoomed(nextZoomed);
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (track && typeof track.getCapabilities === "function") {
      const caps = track.getCapabilities();
      if (caps.zoom) {
        const val = nextZoomed
          ? Math.min(caps.zoom.max, Math.max(caps.zoom.min, 1.5))
          : caps.zoom.min;
        try {
          await track.applyConstraints({ advanced: [{ zoom: val }] });
        } catch {
          // CSS zoom fallback
        }
      }
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    unlockAllBarcodeAudio(true);
    const trimmed = manualCode.trim();
    if (!trimmed) return;
    setManualCode("");
    if (!continuous) {
      stopCamera();
      onCloseRef.current?.();
    }
    onScanRef.current?.(trimmed);
  };

  if (!isOpen) return null;

  return (
    <div onTouchStart={() => unlockAllBarcodeAudio(false)} onPointerDown={() => unlockAllBarcodeAudio(false)} className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white">
      {/* Header */}
      <div className="flex items-center justify-between px-4 pt-safe-top py-3.5 bg-black/60">
        <div>
          <h3 className="text-base font-bold flex items-center gap-2">
            <Camera size={18} className="text-[#E07A5F]" />
            {title}
          </h3>
          <p className="text-xs text-gray-300 mt-0.5">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onCloseRef.current?.();
          }}
          className="rounded-full bg-white/15 p-2 text-white hover:bg-white/25"
          aria-label="닫기"
        >
          <X size={20} />
        </button>
      </div>

      {/* Book / DVD Mode Toggle */}
      {showMediaToggle && (
        <div className="px-4 pb-2 bg-black/60">
          <div className="max-w-md mx-auto grid grid-cols-2 gap-1.5 rounded-2xl bg-white/10 p-1">
            <button
              type="button"
              onClick={() => onMediaTypeChange?.("book")}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition ${
                mediaType === "book"
                  ? "bg-white text-gray-900 shadow-sm"
                  : "text-gray-300 hover:text-white"
              }`}
            >
              <BookOpen size={14} />
              책 (바코드)
            </button>
            <button
              type="button"
              onClick={() => onMediaTypeChange?.("dvd")}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition ${
                mediaType === "dvd"
                  ? "bg-[#E07A5F] text-white shadow-sm"
                  : "text-gray-300 hover:text-white"
              }`}
            >
              <Disc3 size={14} />
              DVD · 음원
            </button>
          </div>
        </div>
      )}

      {/* Camera Viewport */}
      <div className="relative flex-1 flex items-center justify-center overflow-hidden px-4 py-2">
        <div className="relative w-full max-w-md aspect-[3/4] rounded-3xl overflow-hidden bg-black border border-white/15 shadow-2xl">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="w-full h-full object-cover transition-transform duration-200"
            style={{ transform: isZoomed ? "scale(1.35)" : "scale(1)" }}
          />

          {/* Guide Box + Red Laser Line */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div
              className={`relative w-[82%] h-32 rounded-2xl border-2 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] transition ${
                paused ? "border-amber-400/90" : "border-white/70"
              }`}
            >
              <div
                className={`absolute left-2 right-2 top-1/2 -translate-y-1/2 h-0.5 ${
                  paused
                    ? "bg-amber-400"
                    : "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.95)]"
                }`}
              />
            </div>
          </div>

          {/* Status pill */}
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-black/75 px-3.5 py-1 text-[11px] font-bold text-white whitespace-nowrap">
            {paused ? pausedText : statusText}
          </div>

          {/* Zoom Toggle Button */}
          <button
            type="button"
            onClick={toggleZoom}
            className="absolute bottom-3 right-3 flex items-center gap-1 rounded-full bg-black/70 border border-white/25 px-3 py-1.5 text-xs font-bold text-white active:scale-95"
          >
            {isZoomed ? <ZoomOut size={14} /> : <ZoomIn size={14} />}
            <span>{isZoomed ? "1.5x" : "1.0x"}</span>
          </button>

          {mediaType === "dvd" && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#1C1B1A]/95 p-6">
              <div className="w-12 h-12 rounded-2xl bg-[#E07A5F]/20 text-[#E07A5F] flex items-center justify-center mb-3">
                <Disc3 size={24} />
              </div>
              <h4 className="text-base font-bold text-white mb-1">
                DVD · 음원 제목 입력
              </h4>
              <p className="text-xs text-gray-400 text-center mb-5 leading-relaxed">
                바코드 스캔 없이 제목만 입력하면
                <br />
                바로 목록에 추가됩니다.
              </p>
              <form
                onSubmit={handleManualSubmit}
                className="w-full space-y-3"
              >
                <input
                  type="text"
                  autoFocus
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="예: 토토로 DVD, 매직트리하우스 CD"
                  className="w-full rounded-xl bg-white/10 px-3.5 py-3 text-sm text-white placeholder-gray-400 border border-white/20 focus:outline-none focus:border-[#E07A5F]"
                />
                <button
                  type="submit"
                  disabled={!manualCode.trim()}
                  className="w-full rounded-xl bg-[#E07A5F] disabled:opacity-40 py-3 text-sm font-bold text-white shadow-lg"
                >
                  {dvdButtonLabel}
                </button>
              </form>
            </div>
          )}

          {errorMsg && mediaType !== "dvd" && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/85 p-6 text-center">
              <p className="text-sm text-red-300 leading-relaxed">{errorMsg}</p>
            </div>
          )}
        </div>
      </div>

      {/* Manual ISBN Input (Book mode only) */}
      {mediaType !== "dvd" && (
      <form
        onSubmit={handleManualSubmit}
        className="px-4 py-3 pb-safe bg-black/80 border-t border-white/10"
      >
        <div className="max-w-md mx-auto flex gap-2">
          <div className="relative flex-1">
            <Keyboard
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="ISBN 또는 책 제목 직접 입력"
              className="w-full rounded-xl bg-white/10 pl-9 pr-3 py-2.5 text-sm text-white placeholder-gray-400 border border-white/15 focus:outline-none focus:border-[#E07A5F]"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-[#E07A5F] px-4 py-2.5 text-sm font-bold text-white shrink-0"
          >
            확인
          </button>
        </div>
      </form>
      )}
    </div>
  );
}
