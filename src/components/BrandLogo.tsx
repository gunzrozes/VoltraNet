import React, { useEffect, useState } from 'react';
import { Wifi } from 'lucide-react';

interface BrandLogoProps {
  logoUrl?: string;
  alt: string;
  className?: string;
  imgClassName?: string;
  fallback?: React.ReactNode;
  fallbackClassName?: string;
  iconClassName?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  logoUrl,
  alt,
  className = 'w-10 h-10 rounded-xl',
  imgClassName = 'p-0.5 object-contain bg-white dark:bg-slate-900 border theme-border',
  fallback,
  fallbackClassName = 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow',
  iconClassName = 'w-5 h-5',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [logoUrl]);

  const cleanUrl = (logoUrl || '').trim();
  const isDataUrl = cleanUrl.startsWith('data:');

  if (cleanUrl && !failed) {
    return (
      <img
        key={cleanUrl.slice(0, 64) + cleanUrl.length}
        src={cleanUrl}
        alt={alt}
        referrerPolicy="no-referrer"
        crossOrigin={isDataUrl ? undefined : 'anonymous'}
        onError={() => setFailed(true)}
        className={`${className} ${imgClassName} shrink-0`}
      />
    );
  }

  if (fallback) {
    return <>{fallback}</>;
  }

  return (
    <div
      className={`${className} ${fallbackClassName} flex items-center justify-center shrink-0`}
    >
      <Wifi className={iconClassName} />
    </div>
  );
};
