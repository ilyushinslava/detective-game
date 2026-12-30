import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../i18n/context';
import { GAME_TITLE } from '../../constants/gameMeta';
import { ALL_CHARACTERS } from '../../constants/characters';
import { getCharacterPortraitPath } from '../../constants/characterImages';
import { soundManager } from '../../utils/audio';
import { musicManager } from '../../utils/musicManager';
import { useSpatialNavigation } from '../../hooks/useSpatialNavigation';
import { Icons } from '../ui/Icons';

export interface TvHomeViewProps {
  onCreateRoom: () => void;
}

// Порядок в веере, от левого края к правому. Номера соответствуют каталогу.
const poster = [6, 2, 0, 1, 3].map(index => ALL_CHARACTERS[index]);

export const TvHomeView: React.FC<TvHomeViewProps> = ({ onCreateRoom }) => {
  const { t: { gameplay: g, settings }, lang, setLang } = useTranslation();
  const homeRef = useRef<HTMLDivElement>(null);
  const [muted, setMuted] = useState(() => soundManager.getMuted());
  useSpatialNavigation({ containerRef: homeRef, initialFocusSelector: '[data-tv-home-btn="true"]' });

  useEffect(() => {
    soundManager.startTvAmbient();
    return () => {
      soundManager.stopTvAmbient();
    };
  }, []);

  const handleCreate = () => {
    soundManager.play('confirm');
    onCreateRoom();
  };

  return (
    <div ref={homeRef} className="tv-root tv-cinema tv-poster fixed top-0 right-0 bottom-0 left-0 z-50">
      <h1>{GAME_TITLE[lang]}</h1>
      <div className="tv-fan" aria-hidden="true">
        {poster.map(({ id }, index) => (
          <div key={id} className="tv-portrait">
            <img className="size-full object-cover object-top" src={getCharacterPortraitPath(id)} alt="" decoding="async" />
            <span className="absolute top-[5%] rounded-neo-badge bg-black/80 px-[.35em] font-mono font-bold">
              #{id.replace(/^c/, '').padStart(2, '0')}
            </span>
            {index === 1 && (
              <span className="neo-stamp-band neo-stamp-band--alibi">{g.alibi}</span>
            )}
            {index === 2 && <Icons.Crosshair className="absolute bottom-[7%] right-[8%] size-[20%] text-rose-500" />}
          </div>
        ))}
      </div>
      <button type="button" className="tv-cinema-action" data-tv-home-btn="true" onClick={handleCreate}>
        <Icons.Fingerprint className="size-[1.4em]" />
        {g.createRoom}
      </button>
      <div className="flex items-center divide-x divide-white/15">
        <button
          type="button"
          onClick={() => {
            const nextMuted = soundManager.toggleMute();
            musicManager.setEnabled(!nextMuted);
            setMuted(nextMuted);
          }}
        >
          {muted ? <Icons.VolumeOff className="size-[1.3em]" /> : <Icons.VolumeOn className="size-[1.3em]" />}
          {muted ? g.unmuteTv : g.muteTv}
        </button>
        <button type="button" onClick={() => setLang(lang === 'ru' ? 'en' : 'ru')}>
          <Icons.Globe className="size-[1.3em]" />
          {settings.language} · {lang.toUpperCase()}
        </button>
      </div>
    </div>
  );
};
