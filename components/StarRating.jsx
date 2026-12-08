"use client";

import { Star } from "lucide-react";

export default function StarRating({ value = 0, onChange, readonly = false, size = 24 }) {
  const stars = [1, 2, 3, 4, 5];

  const handleSelect = (starIndex, isHalf) => {
    if (readonly || !onChange) return;
    const nextVal = isHalf ? starIndex - 0.5 : starIndex;
    onChange(nextVal === value ? 0 : nextVal);
  };

  return (
    <div className="inline-flex items-center gap-1">
      {stars.map((s) => {
        const filled = value >= s;
        const half = !filled && value >= s - 0.5;

        return (
          <div key={s} className="relative inline-flex" style={{ width: size, height: size }}>
            {/* Base empty star */}
            <Star
              size={size}
              className="text-gray-300"
              fill="none"
              strokeWidth={1.8}
            />
            {/* Filled or Half overlay */}
            {(filled || half) && (
              <div
                className="absolute inset-0 overflow-hidden pointer-events-none"
                style={{ width: filled ? "100%" : "50%" }}
              >
                <Star
                  size={size}
                  className="text-amber-400"
                  fill="#FBBF24"
                  strokeWidth={1.8}
                />
              </div>
            )}
            {/* Interactive left/right click zones */}
            {!readonly && (
              <>
                <button
                  type="button"
                  aria-label={`${s - 0.5}점`}
                  onClick={() => handleSelect(s, true)}
                  className="absolute left-0 top-0 h-full w-1/2 cursor-pointer"
                />
                <button
                  type="button"
                  aria-label={`${s}점`}
                  onClick={() => handleSelect(s, false)}
                  className="absolute right-0 top-0 h-full w-1/2 cursor-pointer"
                />
              </>
            )}
          </div>
        );
      })}
      <span className="ml-1.5 text-sm font-semibold text-amber-600 min-w-[2.2rem]">
        {Number(value || 0).toFixed(1)}
      </span>
    </div>
  );
}
