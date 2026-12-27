import { useState } from 'react';
import { getStoreItemById } from '../lib/store';

interface AvatarProps {
  src?: string | null;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  frameId?: string | null;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-16 h-16 text-lg',
  xl: 'w-24 h-24 text-2xl',
};

const GRADIENTS = [
  'from-blue-700 to-indigo-700',
  'from-indigo-600 to-purple-700',
  'from-purple-600 to-pink-600',
  'from-blue-600 to-violet-600',
  'from-rose-600 to-purple-700',
];

function getGradient(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) % GRADIENTS.length;
  }
  return GRADIENTS[Math.abs(hash) % GRADIENTS.length];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'H';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function Avatar({
  src,
  name,
  size = 'md',
  online,
  frameId,
  className = '',
}: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const safeSrc =
    src && (src.startsWith('https://') || src.startsWith('http://') || src.startsWith('/'))
      ? src
      : '';
  const frameItem = getStoreItemById(frameId);
  const frameClass = frameItem?.ringClass || '';

  return (
    <div
      className={`relative inline-flex shrink-0 rounded-full ${SIZE_CLASSES[size]} ${frameClass} ${className}`}
    >
      {safeSrc && !failed ? (
        <img
          src={safeSrc}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full rounded-full object-cover bg-slate-800"
        />
      ) : (
        <div
          aria-label={name}
          className={`w-full h-full rounded-full bg-gradient-to-br ${getGradient(name)} text-white font-semibold flex items-center justify-center select-none`}
        >
          {getInitials(name)}
        </div>
      )}
      {online && (
        <span
          title="Online"
          className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-[#0b0618]"
        />
      )}
    </div>
  );
}
