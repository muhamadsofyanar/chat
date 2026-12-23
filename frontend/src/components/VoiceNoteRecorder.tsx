// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect, useRef, useState } from 'react';
import { IconButton, Tooltip, Typography } from '@mui/material';
import MicIcon from '@mui/icons-material/Mic';
import StopIcon from '@mui/icons-material/Stop';
import CloseIcon from '@mui/icons-material/Close';
import { swalToast } from '../services/swal';

type Recorder = {
  state: string;
  ondataavailable: ((event: BlobEvent) => void) | null;
  onstop: (() => void) | null;
  onerror: ((event: Event) => void) | null;
  start: () => void;
  stop: () => void;
};

export default function VoiceNoteRecorder({ onRecorded, onRecording, disabled = false }: {
  onRecording?: (active: boolean) => void;
  onRecorded: (file: File, seconds: number) => void;
  disabled?: boolean;
}) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorderRef = useRef<Recorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const startedAtRef = useRef(0);
  const cancelRef = useRef(false);
  const busyRef = useRef(false);

  const mounted = useRef(false);

  useEffect(() => {
    if (!recording || disabled || !onRecording) return;
    onRecording(true);
    const pulse = window.setInterval(() => onRecording(true), 5000);
    return () => { window.clearInterval(pulse); onRecording(false); };
  }, [disabled, recording, onRecording]);

  const release = () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
    setRecording(false);
  };

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - startedAtRef.current) / 1000)), 500);
    return () => window.clearInterval(timer);
  }, [recording]);
  useEffect(() => {
    mounted.current = !disabled;
    return () => {
      mounted.current = false;
      cancelRef.current = true;
      if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
      streamRef.current?.getTracks().forEach(track => track.stop());
    };
  }, [disabled]);

  const start = async () => {
    if (busyRef.current || recorderRef.current || recording || !mounted.current) return;
    busyRef.current = true;
    let microphoneReady = false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) { stream.getTracks().forEach(track => track.stop()); return; }
      streamRef.current = stream;
      microphoneReady = true;
      // The package's CommonJS entry requires Node's global. Use its browser bundle.
      const module = await import('opus-media-recorder/OpusMediaRecorder.umd.js');
      if (!mounted.current || !stream.active) { release(); return; }
      const OpusMediaRecorder = module.default;
      const base = import.meta.env.BASE_URL;
      const recorder = new OpusMediaRecorder(stream, { mimeType: 'audio/ogg' }, {
        encoderWorkerFactory: () => new Worker(`${base}opus/encoderWorker.umd.js`),
        OggOpusEncoderWasmPath: `${base}opus/OggOpusEncoder.wasm`,
      }) as Recorder;
      const chunks: Blob[] = [];
      cancelRef.current = false;
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => { cancelRef.current = true; swalToast('Rekaman audio gagal. Coba lagi.', 'error'); release(); };
      recorder.onstop = () => {
        const duration = Math.max(1, Math.ceil((Date.now() - startedAtRef.current) / 1000));
        if (!cancelRef.current && chunks.length) {
          const file = new File(chunks, `voice-note-${Date.now()}.ogg`, { type: 'audio/ogg' });
          onRecorded(file, duration);
        }
        release();
      };
      recorderRef.current = recorder;
      recorder.start();
      startedAtRef.current = Date.now();
      setSeconds(0);
      setRecording(true);
    } catch {
      release();
      swalToast(microphoneReady ? 'Perekam belum siap. Muat ulang halaman dan coba lagi.' :
        'Mikrofon belum tersedia. Izinkan akses mikrofon di browser, lalu coba lagi.', 'error');
    } finally {
      busyRef.current = false;
    }
  };
  const stop = (discard: boolean) => {
    cancelRef.current = discard;
    setRecording(false);
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    else release();
  };
  return recording ? <>
    <Tooltip title="Selesai merekam"><IconButton color="error" aria-label="Selesai merekam voice note" onClick={() => stop(false)}><StopIcon /></IconButton></Tooltip>
    <Typography variant="caption" color="error">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</Typography>
    <Tooltip title="Batalkan rekaman"><IconButton aria-label="Batalkan rekaman voice note" onClick={() => stop(true)}><CloseIcon /></IconButton></Tooltip>
  </> : <Tooltip title="Rekam voice note"><span><IconButton aria-label="Rekam voice note" onClick={() => void start()} disabled={disabled}><MicIcon /></IconButton></span></Tooltip>;
}
