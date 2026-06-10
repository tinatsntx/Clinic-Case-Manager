import { useEffect, useRef, useState } from "react";

interface CaseSlipPhotoAidProps {
  /** When this key changes the component resets (e.g. pass a form-reset counter). */
  resetKey?: number | string;
}

export function CaseSlipPhotoAid({ resetKey }: CaseSlipPhotoAidProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const currentUrlRef = useRef<string | null>(null);

  // Revoke the current object URL if we have one.
  function revokeCurrentUrl() {
    if (currentUrlRef.current) {
      URL.revokeObjectURL(currentUrlRef.current);
      currentUrlRef.current = null;
    }
  }

  // Reset when the parent form resets (resetKey changes).
  useEffect(() => {
    if (resetKey === undefined) return;
    revokeCurrentUrl();
    setPreviewUrl(null);
    if (inputRef.current) {
      inputRef.current.value = "";
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  // Revoke on unmount.
  useEffect(() => {
    return () => {
      revokeCurrentUrl();
    };
  }, []);

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    // Revoke any prior URL before creating a new one.
    revokeCurrentUrl();

    const url = URL.createObjectURL(file);
    currentUrlRef.current = url;
    setPreviewUrl(url);
  }

  function handleRemove() {
    revokeCurrentUrl();
    setPreviewUrl(null);
    if (inputRef.current) {
      inputRef.current.value = "";
    }
  }

  return (
    <div className="case-slip-photo-aid">
      {!previewUrl && (
        <label className="case-slip-photo-aid-trigger">
          Add case slip photo (reference only)
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="case-slip-photo-aid-input"
            onChange={handleFileChange}
            aria-label="Add case slip photo (reference only)"
          />
        </label>
      )}

      {previewUrl && (
        <div className="case-slip-photo-aid-preview">
          <img
            src={previewUrl}
            alt="Case slip reference photo"
            className="case-slip-photo-aid-img"
          />
          <div className="case-slip-photo-aid-controls">
            <label className="case-slip-photo-aid-replace-trigger">
              Replace photo
              <input
                ref={inputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="case-slip-photo-aid-input"
                onChange={handleFileChange}
                aria-label="Replace case slip photo"
              />
            </label>
            <button
              type="button"
              className="case-slip-photo-aid-remove"
              onClick={handleRemove}
            >
              Remove photo
            </button>
          </div>
        </div>
      )}

      <p className="case-slip-photo-aid-caption">
        Reference only &ndash; not uploaded or saved.
      </p>
    </div>
  );
}
