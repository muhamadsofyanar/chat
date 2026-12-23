// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react';
import { Avatar, Box, Button, CircularProgress, IconButton } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { visuallyHidden } from '@mui/utils';
import MicIcon from '@mui/icons-material/MicRounded';
import PlayIcon from '@mui/icons-material/PlayArrowRounded';
import PauseIcon from '@mui/icons-material/PauseRounded';
import PersonIcon from '@mui/icons-material/PersonRounded';
import ReplayIcon from '@mui/icons-material/RefreshRounded';
import { useQueryClient } from '@tanstack/react-query';
import { inboxOwner, inboxSendHeaders, type ConversationPage } from '../../hooks';
import api from '../../services/api';
import type { ChatMsg } from '../../types';
import { isOutgoingHistoryMessage } from './messagePresentation';
import { useInboxPalette } from './palette';
import { audioClock, isVoiceNote, localVoiceBars, whatsappBars } from './audioWaveform';
import { participantPhoneFor, profilePictureURL } from './mediaDownload';
import MediaDownloadButton from './MediaDownloadButton';

function usePlayedReceipt(agentId: number, message: ChatMsg) {
  const qc = useQueryClient();
  const owner = inboxOwner(qc, agentId);
  const [status, setStatus] = useState<'idle' | 'sending' | 'played' | 'error'>('idle');
  const attempted = useRef(false);
  const played = isOutgoingHistoryMessage(message)
    ? message.delivery_status === 'played' : !!message.audio_played_at || status === 'played';
  const eligible = message.media_type === 'audio' && !message.revoked && !message.from_human && !!message.wa_msg_id && !isOutgoingHistoryMessage(message)
    && !!message.sender && (!message.sender.endsWith('@g.us') || !!message.participant_jid)
    && message.sender !== '0' && message.sender !== '16505361212' && message.sender !== owner;

  // 'playing' requires actual playback. Loading, scrubbing, downloading or
  // opening the conversation must never send a played receipt.
  const markPlayed = async (retry = false) => {
    if (!eligible || played || (attempted.current && !retry) || status === 'sending' || owner !== inboxOwner(qc, agentId)) return;
    attempted.current = true;
    setStatus('sending');
    const body = { sender: message.sender };
    try {
      const { data } = await api.post(`/agents/${agentId}/messages/${encodeURIComponent(message.wa_msg_id!)}/played`,
        body, { headers: inboxSendHeaders(body, owner), timeout: 12_000 });
      if (owner !== inboxOwner(qc, agentId)) return;
      if (!data.ok || !data.played_at) throw new Error('Belum tersinkron');
      qc.setQueryData<ConversationPage>(['conversation', agentId, message.sender], page =>
        page && { ...page, data: page.data.map(row => row.id === message.id && row.wa_msg_id === message.wa_msg_id
          ? { ...row, audio_played_at: data.played_at } : row) });
      setStatus('played');
    } catch {
      setStatus('error');
    }
  };
  return { owner, played, eligible, markPlayed, failed: status === 'error' && !played };
}

function AudioTrack({ audio, bars, position, duration, color, seek }: {
  audio: RefObject<HTMLAudioElement | null>; bars: number[]; position: number; duration: number; color: string; seek: (seconds: number) => void;
}) {
  const wa = useInboxPalette();
  const shape = useId();
  const track = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const player = audio.current;
    const el = track.current;
    if (!player || !el || !duration) return;
    let frame = 0;
    // 'timeupdate' is deliberately coarse. Move just the thumb and waveform
    // mask per frame, using the media clock even after seeking or rate changes.
    const draw = () => {
      const ratio = player.ended ? 0 : Math.min(1, Math.max(0, player.currentTime / duration));
      el.style.setProperty('--played', ratio * 100 + '%');
    };
    const loop = () => {
      draw();
      frame = player.paused || player.ended ? 0 : requestAnimationFrame(loop);
    };
    const start = () => { if (!frame) loop(); };
    const stop = () => { cancelAnimationFrame(frame); frame = 0; draw(); };
    player.addEventListener('playing', start);
    player.addEventListener('pause', stop);
    player.addEventListener('waiting', stop);
    player.addEventListener('ended', stop);
    player.addEventListener('seeking', draw);
    player.addEventListener('seeked', draw);
    start();
    return () => {
      cancelAnimationFrame(frame);
      player.removeEventListener('playing', start);
      player.removeEventListener('pause', stop);
      player.removeEventListener('waiting', stop);
      player.removeEventListener('ended', stop);
      player.removeEventListener('seeking', draw);
      player.removeEventListener('seeked', draw);
    };
  }, [audio, duration]);
  return <Box ref={track} sx={{ position: 'relative', height: 40, display: 'flex', alignItems: 'center',
    '&:has(input:focus-visible)': { outline: '2px solid ' + wa.green, outlineOffset: 2, borderRadius: 1 } }}>
    {bars.length ? <svg aria-hidden="true" width="100%" height="28" viewBox={`0 0 ${bars.length * 4} 28`} preserveAspectRatio="none">
      <defs><g id={shape}>
        {bars.map((height, i) => <rect key={i} x={i * 4 + .6} y={14 - height/2} rx={1.4} width={2.8} height={height} />)}
      </g></defs>
      <use href={'#' + shape} fill={alpha(wa.meta, .5)} />
      <use href={'#' + shape} fill={wa.meta} style={{ clipPath: 'inset(0 calc(100% - var(--played, 0%)) 0 0)' }} />
    </svg> : <Box aria-hidden sx={{ height: 3, width: '100%', bgcolor: alpha(wa.meta, .42), borderRadius: 2 }}>
      <Box sx={{ width: 'var(--played, 0%)', height: '100%', bgcolor: wa.meta }} />
    </Box>}
    <Box aria-hidden sx={{ position: 'absolute', width: '100%', pointerEvents: 'none', transform: 'translate3d(var(--played, 0%), 0, 0)' }}>
      <Box data-audio-thumb sx={{ ml: '-6px', width: 12, height: 12, borderRadius: '50%', bgcolor: color }} />
    </Box>
    <input type="range" aria-label="Posisi pemutaran" min={0} max={duration || 1} disabled={!duration} step={0.01}
      value={Math.min(position, duration || 1)} aria-valuetext={audioClock(position) + ' dari ' + audioClock(duration)}
      style={{ position: 'absolute', opacity: 0, left: -7, margin: 0, width: 'calc(100% + 14px)', height: '100%',
        cursor: duration ? 'pointer' : 'default', touchAction: 'pan-y' }}
      onChange={e => seek(e.currentTarget.valueAsNumber)} />
  </Box>;
}

let activeAudio: HTMLAudioElement | undefined;
let playbackSpeed = 1;

export default function InboxAudio({ agentId, message, url, token }: {
  agentId: number; message: ChatMsg; url: string; token: string;
}) {
  const wa = useInboxPalette();
  const audio = useRef<HTMLAudioElement>(null);
  const voice = isVoiceNote(message);
  const outgoing = isOutgoingHistoryMessage(message);
  const { owner, played, eligible, markPlayed, failed } = usePlayedReceipt(agentId, message);
  const participant = participantPhoneFor(message);
  const contact = outgoing ? owner : message.sender.endsWith('@g.us') ? participant : message.sender;
  const photo = contact ? profilePictureURL(agentId, contact, token) : undefined;
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState(false);
  const [position, setPosition] = useState(0);
  const [length, setLength] = useState(0);
  const [rate, setRate] = useState(playbackSpeed);
  const [decoded, setDecoded] = useState<number[]>([]);
  const original = useMemo(() => whatsappBars(message.audio_waveform), [message.audio_waveform]);
  const bars = original.length ? original : decoded;
  const duration = length || message.audio_seconds || 0;
  const color = played ? wa.tick : outgoing ? wa.meta : '#20b96b';
  const label = voice ? 'pesan suara' : 'audio';
  // Token refreshes from the conversation feed must not restart playing audio.
  const [source, setSource] = useState(url);
  const shortLocalVoice = voice && !!message.media_available && !original.length;
  useEffect(() => {
    const player = audio.current;
    return () => {
      player?.pause();
      if (activeAudio === player) activeAudio = undefined;
    };
  }, []);

  useEffect(() => {
    if (!shortLocalVoice || !length || length > 180 || decoded.length) return;
    const controller = new AbortController();
    void localVoiceBars(source, controller.signal)
      .then(data => { if (!controller.signal.aborted && data.length) setDecoded(data); })
      .catch(() => { /* A seek bar remains usable for unsupported codecs. */ });
    return () => controller.abort();
  }, [shortLocalVoice, length, source, decoded.length]);

  const toggle = () => {
    const player = audio.current;
    if (!player) return;
    if (!player.paused && !error) { player.pause(); return; }
    if (error || (!player.readyState && source !== url)) {
      setSource(url);
      player.src = url;
      player.load();
      setError(false);
    }
    player.playbackRate = playbackSpeed;
    setRate(playbackSpeed);
    setWaiting(true);
    void player.play().catch(reason => {
      setWaiting(false);
      if (reason?.name !== 'AbortError') setError(true);
    });
  };
  const changeSpeed = () => {
    playbackSpeed = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1;
    if (audio.current) audio.current.playbackRate = playbackSpeed;
    setRate(playbackSpeed);
  };
  const seek = (seconds: number) => {
    const player = audio.current;
    if (!player || !Number.isFinite(seconds)) return;
    if (player.readyState === 0) player.preload = 'metadata';
    player.currentTime = seconds;
    setPosition(seconds);
  };
  const speedText = String(rate).replace('.', ',') + 'x';
  const indicator = voice && <Box sx={{ position: 'relative', width: 52, height: 52, flexShrink: 0,
    display: 'grid', placeItems: 'center', order: outgoing ? -1 : 1 }}>
    {playing || position > 0 ? <Button aria-label={`Kecepatan pemutaran ${speedText}`} onClick={changeSpeed}
      sx={{ minWidth: 48, height: 21, minHeight: '21px !important', p: 0, borderRadius: '18px', bgcolor: alpha('#000', .46),
        color: '#fff', textTransform: 'none', fontSize: 13, fontWeight: 600, '&:hover': { bgcolor: alpha('#000', .57) } }}>
      {speedText}
    </Button> : <>
      <Avatar src={photo} data-inbox-private="photos" alt="" sx={{ width: 52, height: 52,
        bgcolor: alpha(wa.meta, .27), color: wa.meta }}>
        <PersonIcon sx={{ fontSize: 36 }} />
      </Avatar>
      <Box role="img" aria-label={played ? 'Sudah diputar' : outgoing ? 'Pesan suara terkirim' : 'Belum diputar'}
        sx={{ display: 'flex', position: 'absolute', bottom: -2, [outgoing ? 'right' : 'left']: -4 }}>
        <MicIcon sx={{ fontSize: 25, color, stroke: outgoing ? wa.bubbleOut : wa.bubbleIn, strokeWidth: 3,
          paintOrder: 'stroke', strokeLinejoin: 'round' }} />
      </Box>
    </>}
  </Box>;

  return <>
    <Box data-audio-player={voice ? 'voice' : 'file'} sx={{ display: 'flex', alignItems: 'center',
      minWidth: 0, width: '100%', height: 58, pl: outgoing && voice ? .75 : .25, pr: voice && !outgoing ? .75 : 1,
      gap: { xs: .5, sm: .75 } }}>
      <audio ref={audio} src={source} hidden preload={shortLocalVoice && !duration ? 'metadata' : 'none'}
        onDurationChange={e => {
          const value = e.currentTarget.duration;
          if (Number.isFinite(value) && value > 0) setLength(value);
        }}
        onPlay={e => {
          if (activeAudio && activeAudio !== e.currentTarget) activeAudio.pause();
          activeAudio = e.currentTarget;
          e.currentTarget.playbackRate = playbackSpeed;
          setRate(playbackSpeed);
          setPlaying(true);
        }}
        onPlaying={() => { setWaiting(false); setError(false); void markPlayed(); }}
        onWaiting={e => setWaiting(!e.currentTarget.paused)}
        onTimeUpdate={e => setPosition(e.currentTarget.currentTime)}
        onPause={() => { setPlaying(false); setWaiting(false); }}
        onEnded={() => { setPlaying(false); setPosition(0); }}
        onError={() => { setError(true); setWaiting(false); setPlaying(false); }} />
      {!voice && <MediaDownloadButton url={url} message={message} />}
      {indicator}
      <IconButton aria-label={error ? 'Muat ulang ' + label : (playing ? 'Jeda ' : 'Putar ') + label}
        onClick={toggle} sx={{ width: 42, height: 44, color: wa.meta, flexShrink: 0, p: 0, mb: .75 }}>
        {waiting ? <CircularProgress size={21} color="inherit" /> :
          error ? <ReplayIcon sx={{ fontSize: 28 }} /> : playing ? <PauseIcon sx={{ fontSize: 32 }} /> : <PlayIcon sx={{ fontSize: 37 }} />}
      </IconButton>
      <Box sx={{ flex: 1, minWidth: 0, pl: .75, pr: !voice || outgoing ? 2.5 : 1.5, alignSelf: 'flex-end' }}>
        <AudioTrack audio={audio} bars={bars} color={color} duration={duration} seek={seek} position={position} />
        <Box data-audio-duration sx={{ color: wa.meta, lineHeight: '15px', fontSize: 12,
          fontVariantNumeric: 'tabular-nums', userSelect: 'none', whiteSpace: 'nowrap', ml: -.5 }}>
          {playing || position ? audioClock(position) : duration ? audioClock(Math.round(duration)) : '–:––'}
        </Box>
      </Box>
      {eligible && played && <Box component="span" role="status" sx={visuallyHidden}>Diputar</Box>}
    </Box>
    {error && <Box role="alert" sx={{ px: 1, color: wa.meta, fontSize: 12 }}>Audio belum bisa diputar.</Box>}
    {failed && <Box sx={{ px: 1, color: wa.meta, fontSize: 12 }}>
      Status belum tersinkron. <Button size="small" sx={{ p: .25, minWidth: 0 }} onClick={() => void markPlayed(true)}>Coba lagi</Button>
    </Box>}
  </>;
}
