import React, { useState, useEffect } from 'react';
import { resolveMediaUrl } from '../../services/api';

interface AvatarProps {
  src?: string | null;
  name?: string | null;
  alt?: string;
  className?: string;
}

/**
 * Renders a user/group avatar image resolved against the backend origin,
 * falling back cleanly to the user's initials if no image is set or loading fails.
 */
export const Avatar: React.FC<AvatarProps> = ({
  src,
  name,
  alt,
  className = 'w-10 h-10 rounded-full',
}) => {
  const [hasError, setHasError] = useState(false);
  const resolvedSrc = resolveMediaUrl(src);

  useEffect(() => {
    setHasError(false);
  }, [resolvedSrc]);

  const getInitials = (displayName?: string | null) => {
    const clean = (displayName || 'U').trim();
    if (!clean) return 'U';
    const parts = clean.split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  };

  if (!resolvedSrc || hasError) {
    return (
      <div
        aria-label={alt || name || 'Avatar'}
        className={`${className} bg-gradient-to-tr from-imo-darkBlue to-imo-accent text-white flex items-center justify-center font-semibold select-none shrink-0`}
      >
        <span className="text-[0.85em] leading-none">{getInitials(name || alt)}</span>
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt || name || 'Avatar'}
      onError={() => setHasError(true)}
      className={`${className} object-cover shrink-0`}
    />
  );
};
