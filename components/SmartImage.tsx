import React, { useEffect, useState } from 'react';

interface SmartImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src?: string;
  thumbSrc?: string;
  useThumb?: boolean;
  priority?: boolean;
  fallbackClassName?: string;
}

export const SmartImage: React.FC<SmartImageProps> = ({
  src,
  thumbSrc,
  useThumb = true,
  priority = false,
  className = '',
  alt = '',
  fallbackClassName,
  onError,
  ...rest
}) => {
  const preferredSrc = (useThumb && thumbSrc ? thumbSrc : src) || src || '';
  const [activeSrc, setActiveSrc] = useState<string>(preferredSrc);
  const [disableCors, setDisableCors] = useState<boolean>(false);
  const [failed, setFailed] = useState<boolean>(false);

  useEffect(() => {
    setActiveSrc(preferredSrc);
    setDisableCors(false);
    setFailed(false);
  }, [preferredSrc]);

  if (!activeSrc || failed) {
    return (
      <div
        className={fallbackClassName || `bg-neutral-800/90 ${className}`}
        aria-label={alt}
      />
    );
  }

  const isRemoteHttp = /^https?:\/\//i.test(activeSrc);

  return (
    <img
      {...rest}
      src={activeSrc}
      alt={alt}
      className={className}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy={isRemoteHttp ? 'no-referrer' : undefined}
      crossOrigin={isRemoteHttp && !disableCors ? 'anonymous' : undefined}
      onError={(e) => {
        if (useThumb && thumbSrc && activeSrc === thumbSrc && src && src !== thumbSrc) {
          setActiveSrc(src);
          setDisableCors(false);
          return;
        }
        if (isRemoteHttp && !disableCors) {
          setDisableCors(true);
          return;
        }
        setFailed(true);
        onError?.(e);
      }}
    />
  );
};
